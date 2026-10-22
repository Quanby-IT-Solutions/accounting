import { readFileSync } from "node:fs"
import type { PoolConfig } from "pg"

/** Resolve TLS once for both runtime and migration tooling; never silently downgrade it. */
export function databaseConnectionOptions(rawUrl: string, environment = process.env): PoolConfig {
	const normalized = rawUrl.replace(
		/:@([^@/]+)@/,
		(_: string, remainder: string) => `:%40${remainder}@`
	)
	let url: URL
	try {
		url = new URL(normalized)
	} catch {
		throw new Error("Invalid PostgreSQL connection URL")
	}
	if (!["postgres:", "postgresql:"].includes(url.protocol))
		throw new Error("A PostgreSQL URL is required")
	const local = ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname)
	const requestedMode =
		environment.DB_SSL_MODE ?? environment.DRIZZLE_SSL_MODE ?? url.searchParams.get("sslmode")
	const localPlaintext =
		local &&
		environment.NODE_ENV !== "production" &&
		(environment.DB_ALLOW_LOCAL_PLAINTEXT === "true" || requestedMode === "disable")
	if (
		!localPlaintext &&
		["disable", "allow", "prefer", "no-verify"].includes(requestedMode ?? "")
	) {
		throw new Error(
			"PostgreSQL requires certificate-verified TLS; plaintext is limited to explicit local development"
		)
	}
	// pg connection-string SSL options replace the supplied ssl object. Handle them
	// here so sslmode=require cannot turn certificate checking off in pg-connection-string.
	const caPath = environment.DB_SSL_CA_FILE ?? url.searchParams.get("sslrootcert")
	const certPath = url.searchParams.get("sslcert")
	const keyPath = url.searchParams.get("sslkey")
	for (const key of ["sslmode", "sslrootcert", "sslcert", "sslkey", "ssl", "uselibpqcompat"])
		url.searchParams.delete(key)
	return {
		connectionString: url.toString(),
		ssl: localPlaintext
			? false
			: {
					rejectUnauthorized: true,
					...(caPath
						? { ca: readFileSync(caPath, "utf8") }
						: environment.DB_SSL_CA
							? { ca: environment.DB_SSL_CA.replace(/\\n/g, "\n") }
							: {}),
					...(certPath ? { cert: readFileSync(certPath, "utf8") } : {}),
					...(keyPath ? { key: readFileSync(keyPath, "utf8") } : {}),
				},
	}
}
