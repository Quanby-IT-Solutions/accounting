/// <reference types="node" />
import "dotenv/config"

import { defineConfig } from "drizzle-kit"

const rawDatabaseUrl = process.env.DATABASE_URL || ""

// Handle common malformed credential pattern: `...user:@password@host...`
// where `@` in password must be URL-encoded as `%40`.
const normalizedDatabaseUrl = rawDatabaseUrl.replace(
	/:@([^@/]+)@/,
	(_: string, passwordRemainder: string) => `:%40${passwordRemainder}@`
)

const databaseUrl = normalizedDatabaseUrl
	.replace(/[?&]sslmode=[^&]*/g, "")
	.replace(/\?$/, "")
	.replace(/&&/g, "&")
const isSupabase = databaseUrl.includes("supabase.com")
const sslMode = process.env.DRIZZLE_SSL_MODE || (isSupabase ? "require" : undefined)
const sslConfig = isSupabase
	? process.env.DRIZZLE_SSL_MODE
		? (sslMode as "require" | "allow" | "prefer" | "verify-full")
		: { rejectUnauthorized: false }
	: undefined

let dbCredentials:
	| {
			url: string
			ssl?: "require" | "allow" | "prefer" | "verify-full" | { rejectUnauthorized: false }
	  }
	| {
			host: string
			port: number
			user: string
			password: string
			database: string
			ssl?: "require" | "allow" | "prefer" | "verify-full" | { rejectUnauthorized: false }
	  }

if (isSupabase) {
	try {
		const parsed = new URL(databaseUrl)
		dbCredentials = {
			host: parsed.hostname,
			port: parsed.port ? Number(parsed.port) : 5432,
			user: decodeURIComponent(parsed.username),
			password: decodeURIComponent(parsed.password),
				database: parsed.pathname.replace(/^\//, "") || "postgres",
			...(sslConfig ? { ssl: sslConfig } : {}),
		}
	} catch {
		dbCredentials = {
			url: databaseUrl,
			...(sslConfig ? { ssl: sslConfig } : {}),
		}
	}
} else {
	dbCredentials = {
		url: databaseUrl,
		...(sslConfig ? { ssl: sslConfig } : {}),
	}
}

export default defineConfig({
	schema: "./src/schema.ts",
	out: "./src/migrations",
	dialect: "postgresql",
	schemaFilter: ["public"],
	dbCredentials,
})
