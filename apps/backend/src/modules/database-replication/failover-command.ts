import { randomUUID } from "node:crypto"
import { setTimeout as delay } from "node:timers/promises"
import { Pool, type PoolClient, type QueryConfig, type QueryResult } from "pg"

import { databaseConnectionOptions } from "@repo/db/client"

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

type Environment = Record<string, string | undefined>
type Side = "source" | "target"
type QueryPool = Pick<Pool, "connect" | "end">
type SafeState = {
	barrierCreated: boolean
	subscriptionDisabled: boolean
	sequencesAdvanced: number
	targetActivated: boolean
	activationOutcomeUncertain: boolean
}
export class PlannedSwitchoverError extends Error {
	constructor(
		public readonly code: string,
		public readonly state?: SafeState
	) {
		super(code)
		this.name = "PlannedSwitchoverError"
	}
}
const identifier = /^[a-zA-Z_][a-zA-Z0-9_]{0,62}$/
const databaseName = /^[a-zA-Z0-9_-]{1,63}$/
const quote = (name: string) => `"${name.replaceAll('"', '""')}"`
const relation = (schema: string, name: string) => `${quote(schema)}.${quote(name)}`
const HASH_FIELDS = [
	"columns_hash",
	"constraints_hash",
	"indexes_hash",
	"triggers_hash",
	"functions_hash",
	"enums_hash",
]
const CONTROL = [
	{ column_name: "barrier_id", udt_name: "uuid", is_nullable: "NO" },
	{ column_name: "target_database", udt_name: "text", is_nullable: "NO" },
	{ column_name: "created_at", udt_name: "timestamptz", is_nullable: "NO" },
]

export function parsePlannedSwitchoverArguments(args: string[]) {
	if (args.length === 1 && args[0] === "--help") return { help: true as const }
	const values: Record<string, string> = {}
	let apply = false
	for (let i = 0; i < args.length; i++) {
		const key = args[i]!
		if (key === "--apply" && !apply) {
			apply = true
			continue
		}
		if (
			![
				"--source-database",
				"--target-database",
				"--source-app-role",
				"--target-app-role",
				"--schema",
				"--publication",
				"--subscription",
				"--fence-confirmation",
				"--timeout-ms",
			].includes(key) ||
			values[key] !== undefined ||
			!args[i + 1]
		)
			throw new PlannedSwitchoverError("SWITCHOVER_INVALID_ARGUMENTS")
		values[key] = args[++i]!
	}
	for (const key of ["--source-database", "--target-database"])
		if (!databaseName.test(values[key] ?? ""))
			throw new PlannedSwitchoverError("SWITCHOVER_EXPECTED_DATABASES_REQUIRED")
	for (const key of ["--source-app-role", "--target-app-role"])
		if (!identifier.test(values[key] ?? ""))
			throw new PlannedSwitchoverError("SWITCHOVER_DEDICATED_ROLES_REQUIRED")
	if (values["--source-app-role"] === values["--target-app-role"])
		throw new PlannedSwitchoverError("SWITCHOVER_DISTINCT_ROLES_REQUIRED")
	for (const key of ["--schema", "--publication", "--subscription"])
		if (values[key] && !identifier.test(values[key]))
			throw new PlannedSwitchoverError("SWITCHOVER_INVALID_IDENTIFIER")
	const timeoutMs = Number(values["--timeout-ms"] ?? 60_000)
	if (!Number.isInteger(timeoutMs) || timeoutMs < 100 || timeoutMs > 300_000)
		throw new PlannedSwitchoverError("SWITCHOVER_INVALID_TIMEOUT")
	if (apply && values["--fence-confirmation"] !== "ALL_WRITERS_PAUSED")
		throw new PlannedSwitchoverError("SWITCHOVER_OPERATOR_FENCE_CONFIRMATION_REQUIRED")
	return {
		help: false as const,
		apply,
		sourceDatabase: values["--source-database"]!,
		targetDatabase: values["--target-database"]!,
		sourceRole: values["--source-app-role"]!,
		targetRole: values["--target-app-role"]!,
		schema: values["--schema"] ?? "public",
		publication: values["--publication"] ?? "qcas_cloud_to_local_v1",
		subscription: values["--subscription"] ?? "qcas_from_cloud_v1",
		timeoutMs,
	}
}
type Options = Exclude<ReturnType<typeof parsePlannedSwitchoverArguments>, { help: true }>

class Session {
	private lost = false
	private released = false
	private readonly onError = () => {
		this.lost = true
	}
	constructor(private readonly client: PoolClient) {
		client.on("error", this.onError)
	}
	async query(text: string, values?: unknown[]): Promise<QueryResult> {
		if (this.lost || this.released) throw new PlannedSwitchoverError("SWITCHOVER_SESSION_LOST")
		const config: QueryConfig & { query_timeout: number } = { text, values, query_timeout: 15_000 }
		const result = await this.client.query(config)
		if (this.lost) throw new PlannedSwitchoverError("SWITCHOVER_SESSION_LOST")
		return result
	}
	close(failed: boolean) {
		this.released = true
		try {
			this.client.release(failed || this.lost)
		} finally {
			this.client.removeListener("error", this.onError)
		}
	}
}

async function inspect(session: Session, database: string, role: string, schema: string) {
	await session.query("BEGIN READ ONLY")
	try {
		await session.query("SET LOCAL statement_timeout = '10s'")
		await session.query("SET LOCAL search_path = pg_catalog")
		const metadata = (await session.query(FAILOVER_SCHEMA_SQL, [schema])).rows[0]
		if (metadata?.database !== database)
			throw new PlannedSwitchoverError("SWITCHOVER_UNEXPECTED_DATABASE")
		const appRole = (await session.query(FAILOVER_ROLE_SQL, [role])).rows[0]
		const clients = Number((await session.query(FAILOVER_CLIENTS_SQL)).rows[0]?.clients)
		const tables = (await session.query(FAILOVER_TABLES_SQL, [schema])).rows
		const sequences = (await session.query(FAILOVER_SEQUENCES_SQL, [schema])).rows
		const control = (await session.query(FAILOVER_CONTROL_SQL)).rows
		return { metadata, appRole, clients, tables, sequences, control }
	} finally {
		await session.query("ROLLBACK")
	}
}

function roleFindings(role: Record<string, any> | undefined, side: Side): string[] {
	const prefix = side.toUpperCase()
	if (!role) return [`${prefix}_ROLE_MISSING`]
	if (
		role.rolsuper ||
		role.rolcreatedb ||
		role.rolcreaterole ||
		role.rolreplication ||
		role.rolbypassrls ||
		role.has_memberships
	)
		return [`${prefix}_ROLE_NOT_DEDICATED`]
	const findings = role.rolcanlogin ? [`${prefix}_ROLE_NOT_FENCED`] : []
	if (side === "target" && role.default_read_only !== "on")
		findings.push("TARGET_READ_ONLY_GUARD_REQUIRED")
	return findings
}
function hasControl(rows: Record<string, any>[]) {
	return (
		rows.length === 3 &&
		rows.every(row => row.barrier_primary_key === true) &&
		CONTROL.every(expected =>
			rows.some(row => Object.entries(expected).every(([key, value]) => row[key] === value))
		)
	)
}

async function assess(source: Session, target: Session, options: Options) {
	const cloud = await inspect(source, options.sourceDatabase, options.sourceRole, options.schema)
	const local = await inspect(target, options.targetDatabase, options.targetRole, options.schema)
	const publication = (await source.query(FAILOVER_PUBLICATION_SQL, [options.publication])).rows
	const subscription = (await target.query(FAILOVER_SUBSCRIPTION_SQL, [options.subscription]))
		.rows[0]
	const findings = [
		...roleFindings(cloud.appRole, "source"),
		...roleFindings(local.appRole, "target"),
	]
	if (cloud.clients !== 0) findings.push("SOURCE_CLIENTS_STILL_CONNECTED")
	if (local.clients !== 0) findings.push("TARGET_CLIENTS_STILL_CONNECTED")
	if (cloud.metadata.in_recovery || local.metadata.in_recovery)
		findings.push("PHYSICAL_STANDBY_NOT_SUPPORTED")
	if (cloud.metadata.wal_level !== "logical") findings.push("SOURCE_LOGICAL_WAL_REQUIRED")
	if (
		Math.floor(Number(cloud.metadata.version) / 10_000) !==
			Math.floor(Number(local.metadata.version) / 10_000) ||
		Number(cloud.metadata.version) < 160000
	)
		findings.push("MATCHING_POSTGRES_MAJOR_16_OR_NEWER_REQUIRED")
	if (cloud.metadata.partitioned_relations || local.metadata.partitioned_relations)
		findings.push("PARTITIONED_TABLES_REQUIRE_OPERATOR_REVIEW")
	if (
		!cloud.tables.length ||
		JSON.stringify(cloud.tables) !== JSON.stringify(local.tables) ||
		HASH_FIELDS.some(key => cloud.metadata[key] !== local.metadata[key])
	)
		findings.push("APPLICATION_SCHEMA_MISMATCH")
	if (!hasControl(cloud.control) || !hasControl(local.control))
		findings.push("REPLICATED_BARRIER_SCHEMA_REQUIRED")
	if (
		Number(cloud.metadata.enabled_subscriptions) !== 0 ||
		Number(local.metadata.enabled_subscriptions) !== 1
	)
		findings.push("UNEXPECTED_ENABLED_SUBSCRIPTIONS")
	const expectedTables = [
		...cloud.tables.map(row => `${row.schema_name}.${row.table_name}`),
		"qcas_failover.barriers",
	].sort()
	const actualTables = publication.map(row => `${row.schemaname}.${row.tablename}`).sort()
	if (
		JSON.stringify(expectedTables) !== JSON.stringify(actualTables) ||
		publication.some(row => row.rowfilter !== null && row.rowfilter !== undefined)
	)
		findings.push("FULL_UNFILTERED_PUBLICATION_REQUIRED")
	// A publication column list must include all live columns, not just a subset.
	for (const row of publication) {
		const columns = (
			await source.query(
				"SELECT attname FROM pg_catalog.pg_attribute WHERE attrelid=pg_catalog.to_regclass($1) AND attnum>0 AND NOT attisdropped ORDER BY attnum",
				[relation(row.schemaname, row.tablename)]
			)
		).rows.map(column => column.attname)
		if (JSON.stringify(columns) !== JSON.stringify(row.columns))
			findings.push("FULL_PUBLICATION_COLUMNS_REQUIRED")
	}
	if (
		!subscription?.subenabled ||
		subscription.pending_relations !== 0 ||
		subscription.relation_count !== expectedTables.length ||
		subscription.subpublications?.length !== 1 ||
		subscription.subpublications[0] !== options.publication
	)
		findings.push("SUBSCRIPTION_NOT_CAUGHT_UP")
	if (
		JSON.stringify(cloud.sequences) !== JSON.stringify(local.sequences) ||
		cloud.metadata.sequence_count !== cloud.sequences.length ||
		local.metadata.sequence_count !== local.sequences.length ||
		cloud.sequences.some(row => BigInt(row.increment) <= 0n || row.cycle)
	)
		findings.push("MATCHING_ASCENDING_OWNED_SEQUENCES_REQUIRED")
	return {
		ready: findings.length === 0,
		findings: [...new Set(findings)],
		tableCount: cloud.tables.length,
		sequenceCount: cloud.sequences.length,
		automaticOutageFailover: false as const,
		manualWriteRoutingRequired: true as const,
		cloud,
		local,
		subscription,
	}
}

/** Sequence changes are forward-only because PostgreSQL setval is not transactional. */
export function plannedSequenceState(
	sequence: { minimum: string; maximum: string; increment: string },
	source: { value: string; is_called: boolean },
	target: { value: string; is_called: boolean },
	maximum: string | null
) {
	const increment = BigInt(sequence.increment)
	if (increment <= 0n) throw new PlannedSwitchoverError("SWITCHOVER_SEQUENCE_DIRECTION")
	const candidates = [
		BigInt(source.value),
		BigInt(target.value),
		BigInt(maximum ?? sequence.minimum),
	]
	const value = candidates.reduce((a, b) => (a > b ? a : b))
	const called = source.is_called || target.is_called || (maximum !== null && maximum !== undefined)
	if (value > BigInt(sequence.maximum) || (called && value + increment > BigInt(sequence.maximum)))
		throw new PlannedSwitchoverError("SWITCHOVER_SEQUENCE_EXHAUSTED")
	return { value: value.toString(), called }
}

function fingerprintQuery(name: string) {
	// Only hashes leave PostgreSQL. Sorting makes row order irrelevant; duplicate rows remain significant.
	return `SELECT count(*)::text AS count,
 encode(sha256(convert_to(coalesce(string_agg(fingerprint,'' ORDER BY fingerprint COLLATE "C"),''),'UTF8')),'hex') AS fingerprint
 FROM (SELECT encode(sha256(convert_to(row_to_json(t)::text,'UTF8')),'hex') AS fingerprint FROM ${name} t) rows`
}

export interface PlannedSwitchoverDependencies {
	poolFactory?: (side: Side, url: string, environment: Environment) => QueryPool
	uuid?: () => string
	sleep?: (milliseconds: number) => Promise<unknown>
	now?: () => number
}

function endpointEnvironment(side: Side, environment: Environment): Environment {
	const prefix = `FAILOVER_${side.toUpperCase()}_`
	return {
		...environment,
		...Object.fromEntries(
			["DB_SSL_MODE", "DB_SSL_CA_FILE", "DB_SSL_CA", "DB_ALLOW_LOCAL_PLAINTEXT"]
				.filter(key => environment[prefix + key] !== undefined)
				.map(key => [key, environment[prefix + key]])
		),
	}
}

/** Planned, operator-controlled switchover only. Never retries SQL on another DB. */
export async function runPlannedSwitchover(
	args: string[],
	environment: Environment,
	dependencies: PlannedSwitchoverDependencies = {}
) {
	const options = parsePlannedSwitchoverArguments(args)
	if (options.help) return { status: "help" as const }
	const sourceUrl = environment.FAILOVER_SOURCE_OPERATOR_URL?.trim()
	const targetUrl = environment.FAILOVER_TARGET_OPERATOR_URL?.trim()
	if (!sourceUrl || !targetUrl || sourceUrl === targetUrl)
		throw new PlannedSwitchoverError("SWITCHOVER_EXPLICIT_DISTINCT_OPERATOR_URLS_REQUIRED")
	const pools: QueryPool[] = []
	const sessions: Session[] = []
	const locked: Session[] = []
	let failed = false
	let transaction = false
	let sourceTransaction = false
	const state: SafeState = {
		barrierCreated: false,
		subscriptionDisabled: false,
		sequencesAdvanced: 0,
		targetActivated: false,
		activationOutcomeUncertain: false,
	}
	const now = dependencies.now ?? Date.now
	const sleep = dependencies.sleep ?? delay
	try {
		for (const [side, url] of [
			["source", sourceUrl],
			["target", targetUrl],
		] as const) {
			const configuration = endpointEnvironment(side, environment)
			const pool = (
				dependencies.poolFactory ??
				((_side, connection, env) =>
					new Pool({
						...databaseConnectionOptions(connection, env),
						max: 1,
						connectionTimeoutMillis: 5000,
						idleTimeoutMillis: 1000,
					}))
			)(side, url, configuration)
			if ("on" in pool && typeof pool.on === "function")
				pool.on("error", () => {
					failed = true
				})
			pools.push(pool)
			sessions.push(new Session(await pool.connect()))
		}
		const [source, target] = sessions as [Session, Session]
		if (options.apply) {
			for (const session of sessions) {
				if (
					(await session.query("SELECT pg_try_advisory_lock(719304684) AS locked")).rows[0]
						?.locked !== true
				)
					throw new PlannedSwitchoverError("SWITCHOVER_OPERATOR_ALREADY_RUNNING")
				locked.push(session)
			}
		}
		let report = await assess(source, target, options)
		const publicReport = () => ({
			ready: report.ready,
			findings: report.findings,
			tableCount: report.tableCount,
			sequenceCount: report.sequenceCount,
			automaticOutageFailover: false,
			manualWriteRoutingRequired: true,
		})
		if (!options.apply) return { status: "inspection" as const, ...publicReport() }
		if (!report.ready) throw new PlannedSwitchoverError("SWITCHOVER_NOT_READY")
		const barrier = (dependencies.uuid ?? randomUUID)()
		await source.query(
			"INSERT INTO qcas_failover.barriers(barrier_id,target_database) VALUES($1::uuid,$2)",
			[barrier, options.targetDatabase]
		)
		state.barrierCreated = true
		const deadline = now() + options.timeoutMs
		while (
			!(
				await target.query(
					"SELECT EXISTS(SELECT 1 FROM qcas_failover.barriers WHERE barrier_id=$1::uuid AND target_database=$2) AS arrived",
					[barrier, options.targetDatabase]
				)
			).rows[0]?.arrived
		) {
			if (now() >= deadline)
				throw new PlannedSwitchoverError("SWITCHOVER_REPLICATION_BARRIER_TIMEOUT")
			await sleep(100)
		}
		// Fencing is checked again after the replicated barrier, before stopping apply.
		report = await assess(source, target, options)
		if (!report.ready) throw new PlannedSwitchoverError("SWITCHOVER_GUARDS_CHANGED")
		await target.query(`ALTER SUBSCRIPTION ${quote(options.subscription)} DISABLE`)
		state.subscriptionDisabled = true
		while (
			(
				await target.query(
					"SELECT EXISTS(SELECT 1 FROM pg_catalog.pg_stat_subscription WHERE subid=$1::oid AND pid IS NOT NULL) AS running",
					[report.subscription.subscription_id]
				)
			).rows[0]?.running
		) {
			if (now() >= deadline)
				throw new PlannedSwitchoverError("SWITCHOVER_SUBSCRIPTION_STOP_TIMEOUT")
			await sleep(100)
		}
		await target.query("BEGIN")
		transaction = true
		await target.query("SET LOCAL lock_timeout = '5s'")
		await target.query("SET LOCAL statement_timeout = '10s'")
		await source.query("BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY")
		sourceTransaction = true
		await source.query("SET LOCAL statement_timeout = '10s'")
		for (const session of [source, target]) {
			await session.query("SET LOCAL search_path = pg_catalog")
			await session.query("SET LOCAL TimeZone = 'UTC'")
			await session.query("SET LOCAL DateStyle = 'ISO, YMD'")
			await session.query("SET LOCAL IntervalStyle = 'postgres'")
			await session.query("SET LOCAL extra_float_digits = 3")
		}
		await target.query(
			`LOCK TABLE ${report.local.tables.map(row => relation(row.schema_name, row.table_name)).join(",")} IN ACCESS EXCLUSIVE MODE`
		)
		for (const table of report.cloud.tables) {
			const name = relation(table.schema_name, table.table_name)
			const sourceData = (await source.query(fingerprintQuery(name))).rows[0]
			const targetData = (await target.query(fingerprintQuery(name))).rows[0]
			if (
				!sourceData ||
				!targetData ||
				sourceData.count !== targetData.count ||
				sourceData.fingerprint !== targetData.fingerprint
			)
				throw new PlannedSwitchoverError("SWITCHOVER_TABLE_DATA_DIFFER")
		}
		for (const sequence of report.cloud.sequences) {
			const name = relation(sequence.sequence_schema, sequence.sequence_name)
			const sourceState = (
				await source.query(`SELECT last_value::text AS value,is_called FROM ${name}`)
			).rows[0]!
			const targetState = (
				await target.query(`SELECT last_value::text AS value,is_called FROM ${name}`)
			).rows[0]!
			const maximum = (
				await target.query(
					`SELECT max(${quote(sequence.column_name)})::text AS maximum FROM ${relation(sequence.table_schema, sequence.table_name)}`
				)
			).rows[0]?.maximum
			const { value, called } = plannedSequenceState(
				sequence,
				sourceState,
				targetState,
				maximum ?? null
			)
			// setval is intentionally forward-only and is NOT rolled back by PostgreSQL.
			await target.query("SELECT pg_catalog.setval($1::regclass,$2::bigint,$3::boolean)", [
				name,
				value,
				called,
			])
			state.sequencesAdvanced++
		}
		await source.query("ROLLBACK")
		sourceTransaction = false
		const finalSourceRole = (await source.query(FAILOVER_ROLE_SQL, [options.sourceRole])).rows[0]
		const finalTargetRole = (await target.query(FAILOVER_ROLE_SQL, [options.targetRole])).rows[0]
		if (
			roleFindings(finalSourceRole, "source").length ||
			roleFindings(finalTargetRole, "target").length ||
			Number((await source.query(FAILOVER_CLIENTS_SQL)).rows[0]?.clients) !== 0 ||
			Number((await target.query(FAILOVER_CLIENTS_SQL)).rows[0]?.clients) !== 0
		)
			throw new PlannedSwitchoverError("SWITCHOVER_FINAL_FENCES_CHANGED")
		await target.query(
			`ALTER ROLE ${quote(options.targetRole)} IN DATABASE ${quote(options.targetDatabase)} SET default_transaction_read_only = off`
		)
		await target.query(`ALTER ROLE ${quote(options.targetRole)} LOGIN`)
		state.activationOutcomeUncertain = true
		await target.query("COMMIT")
		transaction = false
		state.activationOutcomeUncertain = false
		state.targetActivated = true
		return {
			status: "target-ready-for-manual-routing" as const,
			...publicReport(),
			sourceRemainsFenced: true,
			...state,
		}
	} catch (error) {
		failed = true
		if (transaction && sessions[1]) await sessions[1].query("ROLLBACK").catch(() => {})
		if (sourceTransaction && sessions[0]) await sessions[0].query("ROLLBACK").catch(() => {})
		throw new PlannedSwitchoverError(
			error instanceof PlannedSwitchoverError ? error.code : "SWITCHOVER_STOPPED_REVIEW_STATE",
			state
		)
	} finally {
		for (const session of locked.reverse())
			await session.query("SELECT pg_advisory_unlock(719304684)").catch(() => {
				failed = true
			})
		for (const session of sessions) session.close(failed)
		for (const pool of pools) await pool.end().catch(() => {})
	}
}

if (require.main === module)
	runPlannedSwitchover(process.argv.slice(2), process.env)
		.then(report => {
			if (report.status === "help")
				console.log(
					"Dry-run planned switchover: --source-database NAME --target-database NAME --source-app-role ROLE --target-app-role ROLE [--schema public] [--publication NAME] [--subscription NAME]. Apply additionally requires --apply --fence-confirmation ALL_WRITERS_PAUSED and both private FAILOVER_*_OPERATOR_URL settings. This is not automatic outage failover."
				)
			else {
				console.log(JSON.stringify(report, null, 2))
				if (report.status === "inspection" && !report.ready) process.exitCode = 1
			}
		})
		.catch(error => {
			const safe =
				error instanceof PlannedSwitchoverError
					? error
					: new PlannedSwitchoverError("SWITCHOVER_COMMAND_FAILED")
			console.error(
				JSON.stringify({ error: safe.code, ...(safe.state ? { state: safe.state } : {}) })
			)
			process.exitCode = 1
		})
