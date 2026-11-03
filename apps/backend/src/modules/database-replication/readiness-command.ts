import { Pool, type PoolClient } from "pg"

import { databaseConnectionOptions } from "@repo/db/client"

import { DATABASE_READINESS_METADATA_SQL } from "./readiness-query"

type Environment = Record<string, string | undefined>
type ReadinessPool = Pick<Pool, "connect" | "end">

export class DatabaseReadinessCommandError extends Error {
	constructor(public readonly code: string) {
		super(code)
		this.name = "DatabaseReadinessCommandError"
	}
}

function failure(code: string): never {
	throw new DatabaseReadinessCommandError(code)
}

export function parseReadinessArguments(args: string[]) {
	if (args.length === 1 && args[0] === "--help") return { help: true as const }
	let database: string | undefined
	let schema = "public"
	let suppliedSchema = false
	for (let index = 0; index < args.length; index += 2) {
		const option = args[index]
		const value = args[index + 1]
		if (!value) failure("DATABASE_READINESS_INVALID_ARGUMENTS")
		if (option === "--expected-database" && !database) database = value
		else if (option === "--schema" && !suppliedSchema) {
			schema = value
			suppliedSchema = true
		} else failure("DATABASE_READINESS_INVALID_ARGUMENTS")
	}
	if (!database || !/^[a-zA-Z0-9_-]{1,63}$/.test(database))
		failure("DATABASE_READINESS_EXPECTED_DATABASE_REQUIRED")
	if (!/^[a-zA-Z_][a-zA-Z0-9_]{0,62}$/.test(schema)) failure("DATABASE_READINESS_INVALID_SCHEMA")
	return { help: false as const, database, schema }
}

export interface DatabaseReadinessDependencies {
	poolFactory?: (url: string, environment: Environment) => ReadinessPool
}

async function query(client: PoolClient, text: string, values?: unknown[]) {
	const config = { text, values, query_timeout: 5000 }
	return client.query(config)
}

/** Explicit target, metadata-only transaction; no application/config initialization. */
export async function runDatabaseReadinessCommand(
	args: string[],
	environment: Environment,
	dependencies: DatabaseReadinessDependencies = {}
) {
	const options = parseReadinessArguments(args)
	if (options.help) return { status: "help" as const }
	const url = environment.DATABASE_URL?.trim()
	if (!url) failure("DATABASE_READINESS_EXPLICIT_DATABASE_URL_REQUIRED")
	let pool: ReadinessPool | undefined
	let client: PoolClient | undefined
	let transaction = false
	let failed = false
	const sessionError = () => {
		failed = true
	}
	try {
		pool = (
			dependencies.poolFactory ??
			((connection, env) =>
				new Pool({
					...databaseConnectionOptions(connection, env),
					max: 1,
					connectionTimeoutMillis: 5000,
					idleTimeoutMillis: 1000,
				}))
		)(url, environment)
		// Pool-level errors must not become an unhandled EventEmitter failure.
		if ("on" in pool && typeof pool.on === "function") pool.on("error", sessionError)
		client = await pool.connect()
		client.on("error", sessionError)
		await query(client, "BEGIN READ ONLY")
		transaction = true
		await query(client, "SET LOCAL statement_timeout = '5s'")
		await query(client, "SET LOCAL lock_timeout = '1s'")
		await query(client, "SET LOCAL search_path = pg_catalog")
		const target = await query(client, "SELECT current_database() AS database")
		if (target.rows[0]?.database !== options.database)
			failure("DATABASE_READINESS_UNEXPECTED_DATABASE")
		const result = await query(client, DATABASE_READINESS_METADATA_SQL, [options.schema])
		const report = result.rows[0]?.report as Record<string, unknown> | undefined
		if (
			!report ||
			report.database !== options.database ||
			report.automaticFailoverConfigured !== false
		)
			failure("DATABASE_READINESS_INVALID_REPORT")
		return { status: "report" as const, report }
	} catch (error) {
		failed = true
		if (error instanceof DatabaseReadinessCommandError) throw error
		failure("DATABASE_READINESS_CHECK_FAILED")
	} finally {
		if (client) {
			if (transaction)
				await query(client, "ROLLBACK").catch(() => {
					failed = true
				})
			client.release(failed)
			client.removeListener("error", sessionError)
		}
		if (pool) await pool.end().catch(() => undefined)
	}
}

if (require.main === module) {
	runDatabaseReadinessCommand(process.argv.slice(2), process.env)
		.then(result => {
			if (result.status === "help")
				console.log(
					"Read-only database replication report: node apps/backend/dist/modules/database-replication/readiness-command.js --expected-database accounting_pos [--schema public]"
				)
			else console.log(JSON.stringify(result.report, null, 2))
		})
		.catch(error => {
			const code =
				error instanceof DatabaseReadinessCommandError
					? error.code
					: "DATABASE_READINESS_CHECK_FAILED"
			console.error(`Database readiness check failed (${code}). No changes were requested.`)
			process.exitCode = 1
		})
}
