import { existsSync, readFileSync } from "node:fs"
import { resolve } from "node:path"
import { drizzle, type NodePgDatabase } from "drizzle-orm/node-postgres"
import { Pool } from "pg"

import { schema } from "./schema.js"

/**
 * Type for the Drizzle database client
 */
export type DBClient = NodePgDatabase<typeof schema>

/** A root client owns a pool; transaction clients only implement DBClient. */
export type PooledDBClient = DBClient & { $client: Pool }

const DATABASE_ENV_KEYS = [
	"DATABASE_URL",
	"POSTGRES_URL",
	"POSTGRES_PRISMA_URL",
	"POSTGRES_URL_NON_POOLING",
	"SUPABASE_DATABASE_URL",
] as const

function parseDotEnvValue(line: string, key: string) {
	const match = line.match(/^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)\s*$/)
	if (!match || match[1] !== key) return null

	let value = match[2] ?? ""
	const commentIndex = value.search(/\s+#/)
	if (commentIndex >= 0) value = value.slice(0, commentIndex)

	value = value.trim()
	if (
		(value.startsWith('"') && value.endsWith('"')) ||
		(value.startsWith("'") && value.endsWith("'"))
	) {
		value = value.slice(1, -1)
	}

	return value.trim() || null
}

function readDatabaseUrlFromEnvFiles() {
	const candidates = [
		resolve(process.cwd(), ".env"),
		resolve(process.cwd(), "apps/web/.env"),
		resolve(process.cwd(), "apps/backend/.env"),
		resolve(process.cwd(), "packages/db/.env"),
		resolve(process.cwd(), "../../packages/db/.env"),
	]

	for (const filePath of candidates) {
		if (!existsSync(filePath)) continue

		const lines = readFileSync(filePath, "utf8").split(/\r?\n/)
		for (const key of DATABASE_ENV_KEYS) {
			for (const line of lines) {
				const value = parseDotEnvValue(line, key)
				if (value) return value
			}
		}
	}

	return null
}

function resolveDatabaseUrl(connectionString?: string) {
	if (connectionString?.trim()) return connectionString.trim()

	for (const key of DATABASE_ENV_KEYS) {
		const value = process.env[key]
		if (value?.trim()) return value.trim()
	}

	return readDatabaseUrlFromEnvFiles()
}

/**
 * Creates a Drizzle ORM client with the configured schema
 *
 * @param connectionString - Optional connection string. If not provided, uses DATABASE_URL environment variable
 * @returns A Drizzle database client
 * @throws Error if connection string is not provided and DATABASE_URL is not set
 */
export function createDBClient(connectionString?: string): PooledDBClient {
	const rawConnString = resolveDatabaseUrl(connectionString)
	if (!rawConnString) {
		throw new Error(
			`Database connection URL is not set. Configure one of: ${DATABASE_ENV_KEYS.join(", ")}.`
		)
	}

	// Handle malformed credential pattern where password starts with `@`
	// and `@` is not URL-encoded.
	const normalizedConnString = rawConnString.replace(
		/:@([^@/]+)@/,
		(_: string, passwordRemainder: string) => `:%40${passwordRemainder}@`
	)

	const cleanedConnString = normalizedConnString
		.replace(/[?&]sslmode=[^&]*/g, "")
		.replace(/\?$/, "")
		.replace(/&&/g, "&")

	const isSupabase = cleanedConnString.includes("supabase.com")
	if (isSupabase) {
		const sslMode = process.env.DB_SSL_MODE || process.env.DRIZZLE_SSL_MODE || "no-verify"
		const separator = cleanedConnString.includes("?") ? "&" : "?"
		return createPooledDBClient(`${cleanedConnString}${separator}sslmode=${sslMode}`)
	}

	return createPooledDBClient(cleanedConnString)
}

/**
 * Build the pool explicitly instead of letting Drizzle create an unconfigured
 * pool from the connection string. Remote PostgreSQL servers can close idle
 * sockets; pg emits those errors on the pool, and without a listener Node
 * treats them as an unhandled EventEmitter error and terminates the API.
 */
// Reuse pools across services, route handlers, and Next.js development reloads.
// Keep independent connection strings isolated (including test databases).
const poolRegistry = globalThis as typeof globalThis & { __quanbyDbPools?: Map<string, Pool> }
const databasePools = (poolRegistry.__quanbyDbPools ??= new Map<string, Pool>())

function createPooledDBClient(connectionString: string): PooledDBClient {
	const existing = databasePools.get(connectionString)
	if (existing && !existing.ending && !existing.ended) {
		return drizzle({ client: existing, schema })
	}
	const pool = new Pool({
		connectionString,
		max: Number(process.env.DB_POOL_MAX ?? 10),
		idleTimeoutMillis: Number(process.env.DB_POOL_IDLE_TIMEOUT_MS ?? 30_000),
		connectionTimeoutMillis: Number(process.env.DB_POOL_CONNECTION_TIMEOUT_MS ?? 10_000),
		keepAlive: true,
		keepAliveInitialDelayMillis: 10_000,
	})

	databasePools.set(connectionString, pool)

	pool.on("error", error => {
		// pg removes the failed idle client from the pool. Logging the event keeps
		// the request-serving process alive so the next query can obtain a fresh
		// connection instead of crashing Nest with an unhandled "error" event.
		console.error("[DB] PostgreSQL pool discarded an idle connection:", error)
	})

	return drizzle({ client: pool, schema })
}
