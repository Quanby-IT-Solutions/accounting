import { drizzle, type NodePgDatabase } from "drizzle-orm/node-postgres"

import { schema } from "./schema.js"

/**
 * Type for the Drizzle database client
 */
export type DBClient = NodePgDatabase<typeof schema>

/**
 * Creates a Drizzle ORM client with the configured schema
 *
 * @param connectionString - Optional connection string. If not provided, uses DATABASE_URL environment variable
 * @returns A Drizzle database client
 * @throws Error if connection string is not provided and DATABASE_URL is not set
 */
export function createDBClient(connectionString?: string): DBClient {
	const rawConnString = connectionString ?? process.env.DATABASE_URL
	if (!rawConnString) {
		throw new Error("DATABASE_URL environment variable is not set")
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
		return drizzle(`${cleanedConnString}${separator}sslmode=${sslMode}`, { schema })
	}

	return drizzle(cleanedConnString, { schema })
}
