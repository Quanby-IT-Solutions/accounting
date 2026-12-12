import { spawnSync } from "node:child_process"
import { pathToFileURL } from "node:url"
import { eq, sql } from "drizzle-orm"
import { Client } from "pg"

import { createDBClient, databaseConnectionOptions, type DBClient } from "./client.js"
import { historicalDocumentNumberFunctionSql } from "./historical-schema.js"
import { securityEvents } from "./schema.js"
import { lraDemoUsers, seedLraModules } from "./seed-data/lra-cas.js"
import { seedAccountingDemo } from "./seed.js"

export const LRA_DEMO_PASSWORD = "LraCas!Demo2026"
const seedEvent = "lra_cas_demo_initialized"

export function resolveLraDemoUrl(environment: NodeJS.ProcessEnv) {
	if (environment.NODE_ENV === "production")
		throw new Error("Run the LRA CAS demo in a development environment.")

	let url: URL
	try {
		url = new URL(environment.LRA_CAS_DEMO_DATABASE_URL ?? "")
	} catch {
		throw new Error("Set LRA_CAS_DEMO_DATABASE_URL to your local lra_cas_demo PostgreSQL database.")
	}
	if (
		!["postgresql:", "postgres:"].includes(url.protocol) ||
		!["localhost", "127.0.0.1", "[::1]"].includes(url.hostname) ||
		url.pathname !== "/lra_cas_demo" ||
		!url.username ||
		url.hash ||
		(url.search && url.search !== "?sslmode=disable")
	)
		throw new Error("Set LRA_CAS_DEMO_DATABASE_URL to your local lra_cas_demo PostgreSQL database.")
	return url.toString()
}

async function seedState(db: DBClient) {
	const [schema] = (
		await db.execute<{ database: string; users: boolean; companies: boolean; events: boolean }>(sql`
			SELECT current_database() AS database,
				to_regclass('public.users') IS NOT NULL AS users,
				to_regclass('public.companies') IS NOT NULL AS companies,
				to_regclass('public.security_events') IS NOT NULL AS events
		`)
	).rows
	if (schema?.database !== "lra_cas_demo") throw new Error("Unexpected LRA CAS demo database.")
	if (
		schema.events &&
		(
			await db
				.select({ event: securityEvents.eventType })
				.from(securityEvents)
				.where(eq(securityEvents.eventType, seedEvent))
				.limit(1)
		).length
	)
		return "ready" as const

	for (const table of ["users", "companies"] as const) {
		if (!schema[table]) continue
		const [result] = (
			await db.execute<{ populated: boolean }>(sql`
			SELECT EXISTS (SELECT 1 FROM public.${sql.identifier(table)}) AS populated
		`)
		).rows
		if (result?.populated)
			throw new Error(
				"The demo database already contains users or companies. Use an empty demo database."
			)
	}
	return "empty" as const
}

function prepareSchema(connectionString: string) {
	const pnpm = process.env.npm_execpath
	if (!pnpm) throw new Error("Run the LRA CAS demo with pnpm db:seed:lra.")
	const result = spawnSync(process.execPath, [pnpm, "run", "push"], {
		stdio: "inherit",
		env: { ...process.env, DATABASE_URL: connectionString },
	})
	if (result.error) throw result.error
	if (result.status !== 0) throw new Error("LRA CAS demo schema preparation failed.")
}

export async function seedLraDemo(db: DBClient) {
	await db.transaction(async tx => {
		const context = await seedAccountingDemo(tx, LRA_DEMO_PASSWORD, "lra-cas-demo-company")
		await seedLraModules(tx, context, LRA_DEMO_PASSWORD)
		await tx.insert(securityEvents).values({
			userId: context.administratorId,
			eventType: seedEvent,
			details: { fixturePeriod: "2026-12" },
		})
	})
}

async function initializeDemo() {
	const connectionString = resolveLraDemoUrl(process.env)
	process.env.NODE_ENV = "development"
	process.env.DB_SSL_MODE = "disable"
	process.env.DB_ALLOW_UNVERIFIED_TLS_IN_DEVELOPMENT = "false"
	const db = createDBClient(connectionString)
	const lock = new Client(databaseConnectionOptions(connectionString))
	try {
		// A session-level lock covers schema preparation and fixtures, including another CLI invocation.
		await lock.connect()
		await lock.query("SELECT pg_advisory_lock(6170202603)")
		if ((await seedState(db)) === "ready") {
			console.log("LRA CAS demonstration data is already initialized.")
			return
		}
		await db.execute(sql.raw(historicalDocumentNumberFunctionSql()))
		prepareSchema(connectionString)
		await seedLraDemo(db)
		console.log("LRA CAS demonstration data is ready.")
		for (const user of lraDemoUsers) console.log(user.email)
	} finally {
		await Promise.all([lock.end(), db.$client.end()])
	}
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href)
	await initializeDemo()
