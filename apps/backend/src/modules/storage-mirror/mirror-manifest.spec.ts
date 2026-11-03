import { EventEmitter } from "node:events"
import { Pool } from "pg"

import { databaseConnectionOptions } from "@repo/db/client"

import {
	createStorageMirrorManifest,
	MirrorCloudDestinationMismatchError,
	MirrorManifestBusyError,
	MirrorManifestSessionError,
	MirrorManifestStateError,
	PostgresStorageMirrorManifest,
	resolveMirrorSessionDatabaseUrl,
	type LockedMirrorManifest,
	type MirrorIntentInput,
} from "./mirror-manifest"

jest.mock("@repo/db/client", () => ({
	databaseConnectionOptions: jest.fn((connectionString: string) => ({
		connectionString,
		ssl: { rejectUnauthorized: true },
	})),
}))
jest.mock("pg", () => ({
	Pool: jest
		.fn()
		.mockImplementation(() =>
			Object.assign(new (require("node:events").EventEmitter)(), { ending: false, ended: false })
		),
}))

const key = "companies/company-a/profile/11111111-1111-4111-8111-111111111111.png"
const generation = "11111111-1111-4111-8111-111111111111"
const now = new Date("2026-11-03T00:00:00Z")
const input: MirrorIntentInput = {
	generation,
	operation: "put",
	sha256: "a".repeat(64),
	size: 8,
	contentType: "image/png",
	metadata: { originalName: "sample.png" },
	companyId: "company-a",
}
function row(overrides: Record<string, unknown> = {}) {
	return {
		logical_key: key,
		generation,
		operation: "put",
		source_generation: null,
		sha256: "a".repeat(64),
		byte_size: 8,
		content_type: "image/png",
		metadata: {},
		company_id: "company-a",
		status: "published",
		local_available: true,
		cloud_available: false,
		local_attempts: 0,
		cloud_attempts: 2,
		local_next_retry_at: now,
		cloud_next_retry_at: now,
		created_at: now,
		updated_at: now,
		...overrides,
		node_local_available: overrides.local_available ?? true,
		node_local_attempts: 0,
		node_cloud_attempts: 2,
		node_local_next_retry_at: now,
		node_cloud_next_retry_at: now,
	}
}
function fixture() {
	const client = {
		query: jest.fn(async (sql: string, _values?: unknown[]) => {
			if (sql.includes("SELECT version")) return { rows: [{ version: 2 }] }
			if (sql.includes("pg_try_advisory_lock")) return { rows: [{ locked: true }] }
			if (sql.includes("pg_advisory_unlock")) return { rows: [{ unlocked: true }] }
			return { rows: [row()] }
		}),
		release: jest.fn(),
	}
	const raw = Object.assign(new EventEmitter(), {
		query: (config: { text: string; values?: unknown[]; query_timeout: number }) => {
			expect(config.query_timeout).toBe(5000)
			return client.query(config.text, config.values)
		},
		release: client.release,
	})
	const pool = {
		query: jest.fn().mockResolvedValue({ rows: [row()] }),
		connect: jest.fn().mockResolvedValue(raw),
	}
	return {
		client,
		raw,
		pool,
		manifest: new PostgresStorageMirrorManifest(pool as never, "test-node"),
	}
}

describe("durable file manifest", () => {
	it("verifies the shared cloud digest before use and refuses a different destination without rewriting it", async () => {
		const { manifest, client } = fixture()
		const fingerprint = "a".repeat(64)
		const normal = client.query.getMockImplementation()!
		client.query.mockImplementation(async (sql, values) =>
			sql.includes("SELECT cloud_destination_fingerprint")
				? ({ rows: [{ cloud_destination_fingerprint: fingerprint }] } as never)
				: normal(sql, values)
		)
		await manifest.assertCloudDestination(fingerprint)
		await expect(manifest.assertCloudDestination("b".repeat(64))).rejects.toBeInstanceOf(
			MirrorCloudDestinationMismatchError
		)
		expect(
			client.query.mock.calls.some(([sql]) => sql.includes("UPDATE public.storage_mirror_schema"))
		).toBe(false)
	})
	it("claims the destination atomically on the existing locked session without borrowing a second pool connection", async () => {
		const { manifest, client, pool } = fixture()
		const normal = client.query.getMockImplementation()!
		client.query.mockImplementation(async (sql, values) =>
			sql.includes("SELECT cloud_destination_fingerprint")
				? ({ rows: [{ cloud_destination_fingerprint: null }] } as never)
				: normal(sql, values)
		)
		await manifest.withKeyLock(key, store => store.assertCloudDestination("a".repeat(64)))
		expect(pool.connect).toHaveBeenCalledTimes(1)
		const claim = client.query.mock.calls.find(([sql]) =>
			sql.includes("UPDATE public.storage_mirror_schema")
		)!
		expect(claim[0]).toContain("cloud_destination_fingerprint IS NULL")
		expect(claim[1]).toEqual(["a".repeat(64)])
	})
	it("requires a stable deployment identity and refuses a v1 schema before provider work", async () => {
		for (const nodeId of ["", "with spaces", "../disk", "x".repeat(101)])
			expect(() => new PostgresStorageMirrorManifest({} as never, nodeId)).toThrow(
				"STORAGE_MIRROR_NODE_ID"
			)
		expect(() =>
			createStorageMirrorManifest({ REALTIME_DATABASE_URL: "postgresql://host/db" })
		).toThrow("STORAGE_MIRROR_NODE_ID")
		const { manifest, client } = fixture()
		client.query.mockResolvedValueOnce({ rows: [{ locked: true }] } as never)
		client.query.mockResolvedValueOnce({ rows: [{ version: 1 }] } as never)
		const providerWork = jest.fn()
		await expect(manifest.withKeyLock(key, providerWork)).rejects.toThrow("version 2 is required")
		expect(providerWork).not.toHaveBeenCalled()
	})
	it("binds node identity for local status and does not inherit a global disk acknowledgement", async () => {
		const { manifest, client } = fixture()
		client.query.mockResolvedValueOnce({ rows: [{ version: 2 }] } as never)
		const foreignDisk = row()
		delete (foreignDisk as Record<string, unknown>).node_local_available
		client.query.mockResolvedValueOnce({ rows: [foreignDisk] } as never)
		expect((await manifest.current(key))?.localAvailable).toBe(false)
		expect(client.query.mock.calls.at(-1)?.[1]).toEqual([key, "test-node"])
		expect(client.query.mock.calls.at(-1)?.[0]).toContain("n.node_id = $2")
	})
	it("uses the explicit direct/session connection to the same authoritative database", () => {
		jest.mocked(Pool).mockClear()
		const registry = (
			globalThis as typeof globalThis & { __quanbyStorageMirrorPools?: Map<string, Pool> }
		).__quanbyStorageMirrorPools
		registry?.clear()
		const direct =
			"postgresql://synthetic-role:synthetic-password@writer.example.invalid/accounting"
		expect(
			createStorageMirrorManifest({
				STORAGE_MIRROR_NODE_ID: "test-node",
				REALTIME_DATABASE_URL: direct,
				DATABASE_URL: direct,
			})
		).toBeInstanceOf(PostgresStorageMirrorManifest)
		expect(databaseConnectionOptions).toHaveBeenCalledWith(direct, {
			STORAGE_MIRROR_NODE_ID: "test-node",
			REALTIME_DATABASE_URL: direct,
			DATABASE_URL: direct,
		})
		expect(Pool).toHaveBeenCalledTimes(1)
		expect(Pool).toHaveBeenCalledWith(
			expect.objectContaining({
				connectionString: direct,
				max: 4,
				connectionTimeoutMillis: 3000,
				idleTimeoutMillis: 30000,
				allowExitOnIdle: true,
			})
		)
		createStorageMirrorManifest({
			STORAGE_MIRROR_NODE_ID: "test-node",
			REALTIME_DATABASE_URL: direct,
			DATABASE_URL: direct,
		})
		expect(Pool).toHaveBeenCalledTimes(1)
	})
	it("isolates pool capacity settings, replaces ended pools, and consumes idle errors without secrets", () => {
		const direct = "postgresql://role:private-test-password@dedicated.example.invalid/accounting"
		jest.mocked(Pool).mockClear()
		createStorageMirrorManifest({
			STORAGE_MIRROR_NODE_ID: "test-node",
			REALTIME_DATABASE_URL: direct,
			STORAGE_MIRROR_DB_POOL_MAX: "2",
		})
		const first = jest.mocked(Pool).mock.results[0]!.value as Pool
		expect(jest.mocked(Pool).mock.calls[0]![0]).toMatchObject({ max: 2, allowExitOnIdle: true })
		const log = jest.spyOn(console, "error").mockImplementation(() => {})
		expect(() => first.emit("error", new Error("private-test-password"))).not.toThrow()
		expect(JSON.stringify(log.mock.calls)).not.toContain("private-test-password")
		log.mockRestore()
		createStorageMirrorManifest({
			STORAGE_MIRROR_NODE_ID: "test-node",
			REALTIME_DATABASE_URL: direct,
			STORAGE_MIRROR_DB_POOL_MAX: "3",
		})
		expect(Pool).toHaveBeenCalledTimes(2)
		Object.defineProperty(first, "ended", { value: true })
		createStorageMirrorManifest({
			STORAGE_MIRROR_NODE_ID: "test-node",
			REALTIME_DATABASE_URL: direct,
			STORAGE_MIRROR_DB_POOL_MAX: "2",
		})
		expect(Pool).toHaveBeenCalledTimes(3)
	})
	it.each(["0", "21", "1.5", "-1", "NaN", "4x"])(
		"rejects an invalid dedicated pool cap %s before construction",
		value => {
			const before = jest.mocked(Pool).mock.calls.length
			expect(() =>
				createStorageMirrorManifest({
					STORAGE_MIRROR_NODE_ID: "test-node",
					REALTIME_DATABASE_URL: "postgresql://writer/db",
					STORAGE_MIRROR_DB_POOL_MAX: value,
				})
			).toThrow("between 1 and 20")
			expect(jest.mocked(Pool).mock.calls.length).toBe(before)
		}
	)
	it("requires a declared session endpoint and rejects known transaction pooling or a different database", () => {
		expect(() => resolveMirrorSessionDatabaseUrl({ DATABASE_URL: "postgresql://host/db" })).toThrow(
			"Configure"
		)
		for (const endpoint of [
			"postgresql://h.pooler.supabase.com:6543/db",
			"postgresql://ep-a-pooler.aws.neon.tech/db",
			"postgresql://host/db?pgbouncer=true",
			"postgresql://host/db?pool_mode=transaction",
			"postgresql://host/db?host=other",
		])
			expect(() =>
				resolveMirrorSessionDatabaseUrl({
					STORAGE_MIRROR_NODE_ID: "test-node",
					REALTIME_DATABASE_URL: endpoint,
				})
			).toThrow("direct/session")
		expect(() =>
			resolveMirrorSessionDatabaseUrl({
				STORAGE_MIRROR_NODE_ID: "test-node",
				REALTIME_DATABASE_URL: "postgresql://writer/db-a",
				DATABASE_URL: "postgresql://writer/db-b",
			})
		).toThrow("same database")
		const session = "postgresql://h.pooler.supabase.com:5432/db"
		expect(
			resolveMirrorSessionDatabaseUrl({
				STORAGE_MIRROR_NODE_ID: "test-node",
				REALTIME_DATABASE_URL: session,
			})
		).toBe(session)
		expect(
			resolveMirrorSessionDatabaseUrl({
				STORAGE_MIRROR_DATABASE_URL: "postgresql://direct/db",
				STORAGE_MIRROR_NODE_ID: "test-node",
				REALTIME_DATABASE_URL: session,
			})
		).toBe("postgresql://direct/db")
	})
	it("contains an asynchronous checked-out client error during provider I/O and prevents publication", async () => {
		const { manifest, client, raw } = fixture()
		let resume!: () => void
		let signalStarted!: () => void
		const started = new Promise<void>(resolve => {
			signalStarted = resolve
		})
		const provider = new Promise<void>(resolve => {
			resume = resolve
		})
		const pending = manifest.withKeyLock(key, async store => {
			await store.begin(input)
			signalStarted()
			await provider
			await store.acknowledge(generation, "local")
			await store.publish(generation)
		})
		await started
		expect(() => raw.emit("error", new Error("synthetic socket failure"))).not.toThrow()
		resume()
		await expect(pending).rejects.toBeInstanceOf(MirrorManifestSessionError)
		expect(
			client.query.mock.calls.some(
				([sql]) => sql.includes("WITH published") || sql.includes("acknowledged_at = coalesce")
			)
		).toBe(false)
		expect(client.release).toHaveBeenCalledWith(true)
		expect(raw.listenerCount("error")).toBe(0)
	})
	it("does not return a callback success or permit stale store use after its session is lost/released", async () => {
		const { manifest, raw, client } = fixture()
		await expect(
			manifest.withKeyLock(key, async () => {
				raw.emit("error", new Error("synthetic"))
				return "success"
			})
		).rejects.toBeInstanceOf(MirrorManifestSessionError)
		expect(client.release).toHaveBeenCalledWith(true)
		let captured!: LockedMirrorManifest
		await manifest.withKeyLock(key, async store => {
			captured = store
		})
		await expect(captured.publish(generation)).rejects.toBeInstanceOf(MirrorManifestSessionError)
		expect(client.query.mock.calls.some(([sql]) => sql.includes("WITH published"))).toBe(false)
	})
	it("serializes mutations with a session lock and releases it without a long SQL transaction", async () => {
		const { manifest, client } = fixture()
		await manifest.withKeyLock(key, async store => {
			await store.begin(input)
			await store.acknowledge(generation, "local")
			await store.publish(generation)
		})
		const queries = client.query.mock.calls.map(([sql]) => sql)
		expect(queries[0]).toContain("pg_try_advisory_lock")
		expect(queries.at(-1)).toContain("pg_advisory_unlock")
		expect(queries.some(sql => /^\s*(?:BEGIN|COMMIT|ROLLBACK)\b/.test(sql))).toBe(false)
		expect(client.release).toHaveBeenCalledWith(false)
	})
	it("rejects a competing key mutation immediately before invoking the callback", async () => {
		const { manifest, client } = fixture()
		client.query.mockResolvedValueOnce({ rows: [{ locked: false }] } as never)
		const callback = jest.fn()
		await expect(manifest.withKeyLock(key, callback)).rejects.toBeInstanceOf(
			MirrorManifestBusyError
		)
		expect(callback).not.toHaveBeenCalled()
		expect(client.release).toHaveBeenCalledWith(true)
	})
	it("destroys a failed session and always attempts to unlock after callback failure", async () => {
		const { manifest, client } = fixture()
		await expect(
			manifest.withKeyLock(key, async () => {
				throw new Error("synthetic failure")
			})
		).rejects.toThrow("synthetic failure")
		expect(client.query.mock.calls.at(-1)?.[0]).toContain("pg_advisory_unlock")
		expect(client.release).toHaveBeenCalledWith(true)
	})
	it("binds all key/metadata values and commits the current pointer only from an acknowledged staging intent", async () => {
		const { manifest, client } = fixture()
		await manifest.withKeyLock(key, async store => {
			await store.begin({ ...input, metadata: { originalName: "x'); DROP TABLE users; --" } })
			await store.publish(generation)
		})
		const insert = client.query.mock.calls.find(([sql]) =>
			sql.includes("INSERT INTO public.storage_mirror_generations")
		)!
		expect(insert[0]).not.toContain("DROP TABLE")
		expect(insert[1]).toEqual([
			generation,
			key,
			"put",
			null,
			input.sha256,
			8,
			"image/png",
			JSON.stringify({ originalName: "x'); DROP TABLE users; --" }),
			"company-a",
		])
		const publish = client.query.mock.calls.find(([sql]) => sql.includes("WITH published"))![0]
		expect(publish).toContain("status = 'staging'")
		expect(publish).toContain("AND (operation = 'delete' OR local_available OR cloud_available)")
		expect(publish).toContain("INSERT INTO public.storage_mirror_current")
	})
	it("does not publish an unacknowledged put or obsolete operation", async () => {
		const { manifest, client } = fixture()
		await expect(
			manifest.withKeyLock(key, async store => {
				client.query.mockResolvedValueOnce({ rows: [] })
				await store.publish(generation)
			})
		).rejects.toBeInstanceOf(MirrorManifestStateError)
	})
	it("publishes a deletion tombstone without falsely acknowledging physical cleanup", async () => {
		const { manifest, client } = fixture()
		await manifest.withKeyLock(key, async store => {
			await store.begin({ generation, operation: "delete", size: 0 })
			client.query.mockResolvedValueOnce({
				rows: [row({ operation: "delete", local_available: false, cloud_available: false })],
			})
			const deleted = await store.publish(generation)
			expect(deleted.operation).toBe("delete")
			expect(deleted.localAvailable).toBe(false)
			expect(deleted.cloudAvailable).toBe(false)
		})
		expect(
			client.query.mock.calls.some(([sql]) => sql.includes("acknowledged_at = coalesce"))
		).toBe(false)
	})
	it("abandonment only changes unacknowledged staging state and never the visible pointer", async () => {
		const { manifest, client } = fixture()
		await manifest.withKeyLock(key, async store => store.abandon(generation))
		const query = client.query.mock.calls.find(([sql]) => sql.includes("status = 'abandoned'"))![0]
		expect(query).toContain("AND NOT local_available AND NOT cloud_available")
		expect(query).not.toContain("storage_mirror_current")
	})
	it("returns tombstones from reads but excludes them from listing and staged rows from repair", async () => {
		const { manifest, client } = fixture()
		client.query.mockResolvedValueOnce({ rows: [{ version: 2 }] } as never)
		client.query.mockResolvedValueOnce({
			rows: [row({ operation: "delete", sha256: null, byte_size: 0, content_type: null })],
		})
		expect((await manifest.current(key))?.operation).toBe("delete")
		await manifest.listCurrent("companies/company-a/", 50)
		await manifest.dueRepairs(10)
		const list = client.query.mock.calls.find(([sql]) => sql.includes("ORDER BY c.logical_key"))![0]
		const repair = client.query.mock.calls.find(([sql]) => sql.includes("ORDER BY least"))![0]
		expect(list).toContain("g.operation = 'put'")
		expect(repair).toContain("JOIN public.storage_mirror_current")
		expect(repair).toContain("g.status = 'published'")
		expect(repair).toContain("n.cloud_next_retry_at")
	})
	it("provider repair updates require the generation to still be current and pending", async () => {
		const { manifest, client } = fixture()
		await manifest.withKeyLock(key, async store =>
			store.markRepairFailure(generation, "cloud", now)
		)
		const query = client.query.mock.calls.find(([sql]) =>
			sql.includes("cloud_attempts = storage_mirror_nodes.cloud_attempts + 1")
		)!
		expect(query[0]).toContain("AND NOT g.cloud_available")
		expect(query[0]).toContain("c.logical_key = $2 AND c.generation = $1")
		expect(query[1]).toEqual([generation, key, now, "test-node"])
	})
	it.each([
		{ ...input, size: 0 },
		{ ...input, sha256: null },
		{ ...input, metadata: { value: 1 } },
		{ ...input, sourceGeneration: generation },
		{ ...input, contentType: "image/png\r\nx" },
		{ ...input, operation: "delete", size: 8 },
		{ ...input, size: 21 * 1024 * 1024 },
	])("rejects malformed intents before inserting metadata", async invalid => {
		const { manifest, client } = fixture()
		await expect(
			manifest.withKeyLock(key, store => store.begin(invalid as MirrorIntentInput))
		).rejects.toThrow()
		expect(client.query.mock.calls.some(([sql]) => sql.includes("INSERT INTO"))).toBe(false)
	})
	it("rejects unbounded batches and invalid provider interpolation", async () => {
		const { manifest } = fixture()
		await expect(manifest.listCurrent("", 1001)).rejects.toThrow()
		await expect(manifest.dueRepairs(0)).rejects.toThrow()
		await expect(
			manifest.withKeyLock(key, store => store.acknowledge(generation, "cloud;DROP" as never))
		).rejects.toThrow()
	})
})
