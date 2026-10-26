import { getTableName } from "drizzle-orm"
import { PgDialect } from "drizzle-orm/pg-core"

import { requireCompanyActor } from "@/common/security/actor-policy"

import { GamStateService } from "./gam-state.service"

jest.mock("@repo/db/client", () => ({ createDBClient: jest.fn(() => ({})) }))
jest.mock("@/common/security/actor-policy", () => ({ requireCompanyActor: jest.fn() }))

function fixture(initial?: {
	moduleKey: string
	collectionKey: string
	payload: unknown
	updatedAt: Date
	updatedBy: string
}) {
	const service = new GamStateService()
	const rows = new Map<string, any>()
	if (initial) rows.set(`${initial.moduleKey}:${initial.collectionKey}`, initial)
	const writes: any[] = [],
		locks: string[] = [],
		audits: any[] = []
	let queue = Promise.resolve()
	const dialect = new PgDialect()
	const select = () => ({
		from: () => ({
			where: (predicate: any) => ({
				limit: async () => {
					const [moduleKey, collectionKey] = dialect.sqlToQuery(predicate).params
					const row = rows.get(`${moduleKey}:${collectionKey}`)
					return row ? [row] : []
				},
			}),
		}),
	})
	const tx = {
		execute: async (statement: any) => {
			locks.push(String(dialect.sqlToQuery(statement).params[0]))
		},
		select,
		insert: (table: any) => ({
			values: (value: any) => {
				if (getTableName(table) === "gam_activity_logs") {
					audits.push(value)
					return Promise.resolve()
				}
				return {
					onConflictDoUpdate: async () => {
						writes.push(value)
						rows.set(`${value.moduleKey}:${value.collectionKey}`, value)
					},
				}
			},
		}),
		delete: () => ({
			where: async (predicate: any) => {
				const [moduleKey, collectionKey] = dialect.sqlToQuery(predicate).params
				writes.push({ deleted: `${moduleKey}:${collectionKey}` })
				rows.delete(`${moduleKey}:${collectionKey}`)
			},
		}),
	}
	const db = {
		select,
		transaction: async (callback: (client: any) => Promise<unknown>) => {
			const previous = queue
			let release!: () => void
			queue = new Promise<void>(resolve => {
				release = resolve
			})
			await previous
			try {
				return await callback(tx)
			} finally {
				release()
			}
		},
	}
	Object.defineProperty(service, "db", { value: db })
	return { service, rows, writes, locks, audits }
}

const initial = {
	moduleKey: "reports-pr:company:company-a",
	collectionKey: "rows",
	payload: [{ id: "old" }],
	updatedAt: new Date("2026-01-01T00:00:00.000Z"),
	updatedBy: "previous",
}
const params = {
	moduleKey: "reports-pr",
	collectionKey: "rows",
	payload: [{ id: "new" }],
	actorId: "actor-a",
}

describe("company collection concurrency and write attribution", () => {
	beforeEach(() =>
		jest
			.mocked(requireCompanyActor)
			.mockImplementation(
				async id => ({ id, companyId: id === "actor-a" ? "company-a" : "company-b" }) as never
			)
	)
	it.each([undefined, null, "2025-01-01T00:00:00.000Z"])(
		"rejects missing/stale versions without writes or fabricated audit history: %s",
		async expectedUpdatedAt => {
			const { service, writes, audits } = fixture(initial)
			await expect(service.upsertCollection({ ...params, expectedUpdatedAt })).rejects.toThrow(
				"collection changed"
			)
			expect(writes).toEqual([])
			expect(audits).toEqual([])
		}
	)
	it("allows only one of two concurrent writers holding the same version", async () => {
		const { service, writes, locks, audits } = fixture(initial)
		const expectedUpdatedAt = initial.updatedAt.toISOString()
		const result = await Promise.allSettled([
			service.upsertCollection({ ...params, expectedUpdatedAt }),
			service.upsertCollection({ ...params, payload: [{ id: "other" }], expectedUpdatedAt }),
		])
		expect(result.filter(row => row.status === "fulfilled")).toHaveLength(1)
		expect(result.filter(row => row.status === "rejected")).toHaveLength(1)
		expect(writes).toHaveLength(1)
		expect(audits).toHaveLength(1)
		expect(locks).toEqual([
			"reports-pr:company:company-a:rows",
			"reports-pr:company:company-a:rows",
		])
		expect(writes[0].updatedBy).toBe("actor-a")
	})
	it("does not read or overwrite company B's exact collection namespace", async () => {
		const foreign = { ...initial, moduleKey: "reports-pr:company:company-b" }
		const { service, rows } = fixture(foreign)
		await expect(service.getCollection("reports-pr", "rows", "actor-a")).resolves.toEqual({
			found: false,
			payload: null,
		})
		await expect(
			service.upsertCollection({ ...params, expectedUpdatedAt: initial.updatedAt.toISOString() })
		).rejects.toThrow("collection changed")
		expect(rows.get("reports-pr:company:company-b:rows")).toEqual(foreign)
		await expect(
			service.upsertCollection({
				...params,
				moduleKey: "reports-pr:company:company-b",
				expectedUpdatedAt: null,
			})
		).rejects.toThrow()
	})
	it("requires the latest version for deletion too", async () => {
		const { service, writes } = fixture(initial)
		await expect(service.deleteCollection({ ...params, expectedUpdatedAt: null })).rejects.toThrow(
			"collection changed"
		)
		expect(writes).toHaveLength(0)
		await expect(
			service.deleteCollection({ ...params, expectedUpdatedAt: initial.updatedAt.toISOString() })
		).resolves.toMatchObject({ ok: true })
		expect(writes).toEqual([{ deleted: "reports-pr:company:company-a:rows" }])
	})
	it("keeps supplemental inventory collections company-owned and version-checked", async () => {
		const foreign = {
			...initial,
			moduleKey: "supply-inventory-item:company:company-b",
			collectionKey: "units-v1",
		}
		const { service, rows, writes } = fixture(foreign)
		await expect(
			service.getCollection("supply-inventory-item", "units-v1", "actor-a")
		).resolves.toEqual({
			found: false,
			payload: null,
		})
		const own = { ...params, moduleKey: "supply-inventory-item", collectionKey: "units-v1" }
		await expect(service.upsertCollection(own)).rejects.toThrow("collection changed")
		await expect(
			service.upsertCollection({ ...own, expectedUpdatedAt: null })
		).resolves.toMatchObject({ ok: true })
		expect(writes[0].moduleKey).toBe("supply-inventory-item:company:company-a")
		expect(rows.get(`${foreign.moduleKey}:units-v1`)).toEqual(foreign)
		await expect(
			service.deleteCollection({ ...own, expectedUpdatedAt: foreign.updatedAt.toISOString() })
		).rejects.toThrow("collection changed")
		await expect(service.getCollection(foreign.moduleKey, "units-v1", "actor-a")).rejects.toThrow()
	})
})
