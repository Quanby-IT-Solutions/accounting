import { EventEmitter } from "node:events"

import {
	parsePlannedSwitchoverArguments,
	plannedSequenceState,
	runPlannedSwitchover,
} from "./failover-command"
import {
	FAILOVER_CLIENTS_SQL,
	FAILOVER_CONTROL_SQL,
	FAILOVER_PUBLICATION_SQL,
	FAILOVER_ROLE_SQL,
	FAILOVER_SCHEMA_SQL,
	FAILOVER_SEQUENCES_SQL,
	FAILOVER_SUBSCRIPTION_SQL,
	FAILOVER_TABLES_SQL,
} from "./failover-query"

jest.mock("@repo/db/client", () => ({ databaseConnectionOptions: jest.fn() }))

const args = [
	"--source-database",
	"source_db",
	"--target-database",
	"target_db",
	"--source-app-role",
	"source_app",
	"--target-app-role",
	"target_app",
]
const applyArgs = [...args, "--apply", "--fence-confirmation", "ALL_WRITERS_PAUSED"]
const environment = {
	FAILOVER_SOURCE_OPERATOR_URL: "postgresql://private-source.invalid/source_db",
	FAILOVER_TARGET_OPERATOR_URL: "postgresql://private-target.invalid/target_db",
}
const sequence = {
	sequence_schema: "public",
	sequence_name: "invoices_id_seq",
	table_schema: "public",
	table_name: "invoices",
	column_name: "id",
	increment: "1",
	minimum: "1",
	maximum: "9223372036854775807",
	cycle: false,
}

function fixture(
	options: {
		source?: Record<string, unknown>
		target?: Record<string, unknown>
		sourceRole?: Record<string, unknown>
		targetRole?: Record<string, unknown>
		clients?: number
		pending?: number
		primaryKey?: boolean
		rowfilter?: string
		arrived?: boolean
		dataMismatch?: boolean
		failure?: string
	} = {}
) {
	const events: { side: string; text: string; values?: unknown[] }[] = []
	let time = 0
	const clients = ["source", "target"].map(side =>
		Object.assign(new EventEmitter(), {
			query: jest.fn(async ({ text, values }: { text: string; values?: unknown[] }) => {
				events.push({ side, text, values })
				if (options.failure && text.includes(options.failure))
					throw new Error(environment.FAILOVER_SOURCE_OPERATOR_URL)
				if (text === FAILOVER_SCHEMA_SQL)
					return {
						rows: [
							{
								database: `${side}_db`,
								version: 160015,
								wal_level: "logical",
								in_recovery: false,
								enabled_subscriptions: side === "source" ? 0 : 1,
								partitioned_relations: 0,
								sequence_count: 1,
								columns_hash: "same",
								...options[side as "source" | "target"],
							},
						],
					}
				if (text === FAILOVER_ROLE_SQL)
					return {
						rows: [
							{
								rolcanlogin: false,
								rolsuper: false,
								rolcreatedb: false,
								rolcreaterole: false,
								rolreplication: false,
								rolbypassrls: false,
								has_memberships: false,
								default_read_only: side === "target" ? "on" : "off",
								...options[side === "source" ? "sourceRole" : "targetRole"],
							},
						],
					}
				if (text === FAILOVER_CLIENTS_SQL) return { rows: [{ clients: options.clients ?? 0 }] }
				if (text === FAILOVER_TABLES_SQL)
					return { rows: [{ schema_name: "public", table_name: "invoices" }] }
				if (text === FAILOVER_SEQUENCES_SQL) return { rows: [sequence] }
				if (text === FAILOVER_CONTROL_SQL)
					return {
						rows: [
							{
								column_name: "barrier_id",
								udt_name: "uuid",
								is_nullable: "NO",
								barrier_primary_key: options.primaryKey ?? true,
							},
							{
								column_name: "target_database",
								udt_name: "text",
								is_nullable: "NO",
								barrier_primary_key: options.primaryKey ?? true,
							},
							{
								column_name: "created_at",
								udt_name: "timestamptz",
								is_nullable: "NO",
								barrier_primary_key: options.primaryKey ?? true,
							},
						],
					}
				if (text === FAILOVER_PUBLICATION_SQL)
					return {
						rows: [
							{
								schemaname: "public",
								tablename: "invoices",
								columns: ["id", "note"],
								rowfilter: options.rowfilter ?? null,
							},
							{
								schemaname: "qcas_failover",
								tablename: "barriers",
								columns: ["barrier_id", "target_database", "created_at"],
								rowfilter: null,
							},
						],
					}
				if (text === FAILOVER_SUBSCRIPTION_SQL)
					return {
						rows: [
							{
								subscription_id: "42",
								subenabled: true,
								subpublications: ["qcas_cloud_to_local_v1"],
								relation_count: 2,
								pending_relations: options.pending ?? 0,
							},
						],
					}
				if (text.startsWith("SELECT attname"))
					return {
						rows: (String(values?.[0]).includes('"barriers"')
							? ["barrier_id", "target_database", "created_at"]
							: ["id", "note"]
						).map(attname => ({ attname })),
					}
				if (text.includes("pg_try_advisory_lock")) return { rows: [{ locked: true }] }
				if (text.includes("AS arrived")) return { rows: [{ arrived: options.arrived ?? true }] }
				if (text.includes("AS running")) return { rows: [{ running: false }] }
				if (text.includes("AS fingerprint"))
					return {
						rows: [
							{
								count: "2",
								fingerprint: options.dataMismatch && side === "target" ? "different" : "same",
							},
						],
					}
				if (text.startsWith("SELECT last_value"))
					return { rows: [{ value: side === "source" ? "100" : "2", is_called: true }] }
				if (text.startsWith("SELECT max(")) return { rows: [{ maximum: "2" }] }
				return { rows: [] }
			}),
			release: jest.fn(),
		})
	)
	const pools = clients.map(client => ({
		connect: jest.fn(async () => client),
		end: jest.fn(async () => {}),
	}))
	return {
		events,
		clients,
		pools,
		poolFactory: jest.fn((side: string) => pools[side === "source" ? 0 : 1] as never),
		uuid: () => "00000000-0000-4000-8000-000000000001",
		now: () => time,
		sleep: async (milliseconds: number) => {
			time += milliseconds
		},
	}
}

describe("operator controlled planned database switchover", () => {
	it("defaults to inspection and requires explicit databases, roles, operator URLs and apply attestation", async () => {
		expect(parsePlannedSwitchoverArguments(args)).toMatchObject({ apply: false })
		expect(() => parsePlannedSwitchoverArguments([...args, "--apply"])).toThrow(
			"SWITCHOVER_OPERATOR_FENCE_CONFIRMATION_REQUIRED"
		)
		expect(() => parsePlannedSwitchoverArguments([])).toThrow(
			"SWITCHOVER_EXPECTED_DATABASES_REQUIRED"
		)
		expect(() =>
			parsePlannedSwitchoverArguments(
				args.map(value => (value === "target_app" ? "source_app" : value))
			)
		).toThrow("SWITCHOVER_DISTINCT_ROLES_REQUIRED")
		const f = fixture()
		await expect(runPlannedSwitchover(args, {}, f)).rejects.toMatchObject({
			code: "SWITCHOVER_EXPLICIT_DISTINCT_OPERATOR_URLS_REQUIRED",
		})
		expect(f.poolFactory).not.toHaveBeenCalled()
	})
	it("inspects using SELECT and read-only transactions without installing schema, barriers, locks or changing roles", async () => {
		const f = fixture()
		await expect(runPlannedSwitchover(args, environment, f)).resolves.toMatchObject({
			status: "inspection",
			ready: true,
			automaticOutageFailover: false,
			manualWriteRoutingRequired: true,
		})
		for (const { text } of f.events)
			expect(text.trim()).toMatch(/^(SELECT|BEGIN READ ONLY|SET LOCAL|ROLLBACK)/)
		expect(f.events.some(({ text }) => /INSERT|ALTER|CREATE|advisory_lock/.test(text))).toBe(false)
		for (const client of f.clients) expect(client.release).toHaveBeenCalledWith(false)
	})
	it.each([
		[{ source: { wal_level: "replica" } }, "SOURCE_LOGICAL_WAL_REQUIRED"],
		[{ sourceRole: { rolsuper: true } }, "SOURCE_ROLE_NOT_DEDICATED"],
		[{ sourceRole: { has_memberships: true } }, "SOURCE_ROLE_NOT_DEDICATED"],
		[{ sourceRole: { rolcanlogin: true } }, "SOURCE_ROLE_NOT_FENCED"],
		[{ targetRole: { default_read_only: "off" } }, "TARGET_READ_ONLY_GUARD_REQUIRED"],
		[{ clients: 1 }, "SOURCE_CLIENTS_STILL_CONNECTED"],
		[{ pending: 1 }, "SUBSCRIPTION_NOT_CAUGHT_UP"],
		[{ primaryKey: false }, "REPLICATED_BARRIER_SCHEMA_REQUIRED"],
		[{ rowfilter: "id > 5" }, "FULL_UNFILTERED_PUBLICATION_REQUIRED"],
		[{ target: { columns_hash: "different" } }, "APPLICATION_SCHEMA_MISMATCH"],
		[{ source: { sequence_count: 2 } }, "MATCHING_ASCENDING_OWNED_SEQUENCES_REQUIRED"],
		[{ source: { partitioned_relations: 1 } }, "PARTITIONED_TABLES_REQUIRE_OPERATOR_REVIEW"],
	] as const)("refuses unsafe preconditions %j", async (options, finding) => {
		const f = fixture(options)
		await expect(runPlannedSwitchover(args, environment, f)).resolves.toMatchObject({
			ready: false,
			findings: expect.arrayContaining([finding]),
		})
		await expect(runPlannedSwitchover(applyArgs, environment, f)).rejects.toMatchObject({
			code: "SWITCHOVER_NOT_READY",
		})
		expect(f.events.some(({ text }) => text.startsWith("INSERT") || text.startsWith("ALTER"))).toBe(
			false
		)
	})
	it("waits for the committed replicated barrier before disabling apply or permitting any target write", async () => {
		const f = fixture({ arrived: false })
		await expect(
			runPlannedSwitchover([...applyArgs, "--timeout-ms", "100"], environment, f)
		).rejects.toMatchObject({
			code: "SWITCHOVER_REPLICATION_BARRIER_TIMEOUT",
			state: { barrierCreated: true, subscriptionDisabled: false, targetActivated: false },
		})
		expect(f.events.some(({ text }) => text.startsWith("ALTER") || text.includes("setval"))).toBe(
			false
		)
	})
	it("preserves the target fence when matching row counts conceal different data", async () => {
		const f = fixture({ dataMismatch: true })
		await expect(runPlannedSwitchover(applyArgs, environment, f)).rejects.toMatchObject({
			code: "SWITCHOVER_TABLE_DATA_DIFFER",
			state: { subscriptionDisabled: true, targetActivated: false },
		})
		expect(
			f.events.some(({ text }) => text.startsWith("ALTER ROLE") || text.includes("setval"))
		).toBe(false)
		expect(f.events.filter(({ text }) => text === "ROLLBACK").length).toBeGreaterThan(2)
	})
	it("activates only the target after barrier, data parity and forward-only sequence reconciliation, leaving the source fenced", async () => {
		const f = fixture()
		await expect(runPlannedSwitchover(applyArgs, environment, f)).resolves.toMatchObject({
			status: "target-ready-for-manual-routing",
			sourceRemainsFenced: true,
			sequencesAdvanced: 1,
			targetActivated: true,
			activationOutcomeUncertain: false,
		})
		const position = (text: string) => f.events.findIndex(event => event.text.includes(text))
		expect(position("INSERT INTO qcas_failover")).toBeLessThan(position("AS arrived"))
		expect(position("AS arrived")).toBeLessThan(position("ALTER SUBSCRIPTION"))
		expect(position("ALTER SUBSCRIPTION")).toBeLessThan(position("LOCK TABLE"))
		expect(position("AS fingerprint")).toBeLessThan(position("setval"))
		expect(position("setval")).toBeLessThan(position('ALTER ROLE "target_app" LOGIN'))
		expect(f.events.filter(event => event.text.includes("setval"))).toEqual([
			expect.objectContaining({
				side: "target",
				values: ['"public"."invoices_id_seq"', "100", true],
			}),
		])
		expect(
			f.events
				.filter(event => event.text.startsWith("ALTER ROLE"))
				.every(event => event.side === "target" && !event.text.includes("source_app"))
		).toBe(true)
	})
	it("reports uncertain activation if COMMIT acknowledgement is lost and never retries or modifies the source", async () => {
		const f = fixture({ failure: "COMMIT" })
		const error = await runPlannedSwitchover(applyArgs, environment, f).catch(value => value)
		expect(error).toMatchObject({
			code: "SWITCHOVER_STOPPED_REVIEW_STATE",
			state: { sequencesAdvanced: 1, targetActivated: false, activationOutcomeUncertain: true },
		})
		expect(error.message).not.toContain("postgresql")
		expect(f.events.filter(event => event.text === "COMMIT")).toHaveLength(1)
	})
	it("treats checked-out connection errors as a lost session and destroys it", async () => {
		const f = fixture()
		const original = f.clients[0]!.query.getMockImplementation()!
		f.clients[0]!.query.mockImplementation(async config => {
			if (config.text === FAILOVER_SCHEMA_SQL)
				f.clients[0]!.emit("error", new Error("synthetic interruption"))
			return original(config)
		})
		await expect(runPlannedSwitchover(applyArgs, environment, f)).rejects.toMatchObject({
			code: "SWITCHOVER_SESSION_LOST",
		})
		expect(f.clients[0]!.release).toHaveBeenCalledWith(true)
		expect(f.events.some(event => event.text.startsWith("INSERT"))).toBe(false)
	})
})

describe("forward-only sequence reconciliation", () => {
	it("preserves values beyond JavaScript Number precision and never lowers an advanced target", () => {
		expect(
			plannedSequenceState(
				sequence,
				{ value: "9007199254740993", is_called: true },
				{ value: "9007199254741000", is_called: true },
				"42"
			)
		).toEqual({ value: "9007199254741000", called: true })
	})
	it("preserves an unused sequence and accounts for manual identifiers above both counters", () => {
		expect(
			plannedSequenceState(
				sequence,
				{ value: "1", is_called: false },
				{ value: "1", is_called: false },
				null
			)
		).toEqual({ value: "1", called: false })
		expect(
			plannedSequenceState(
				sequence,
				{ value: "2", is_called: true },
				{ value: "1", is_called: false },
				"999"
			)
		).toEqual({ value: "999", called: true })
	})
	it("rejects exhausted counters instead of activating a target that will immediately collide or wrap", () => {
		expect(() =>
			plannedSequenceState(
				sequence,
				{ value: sequence.maximum, is_called: true },
				{ value: "1", is_called: false },
				null
			)
		).toThrow("SWITCHOVER_SEQUENCE_EXHAUSTED")
	})
})
