import { readFileSync } from "node:fs"
import type { PoolConfig } from "pg"

/** Resolve TLS once for runtime and tooling; certificate exceptions must be explicit. */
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
	if (
		requestedMode &&
		!["require", "verify-ca", "verify-full", "no-verify", "disable", "allow", "prefer"].includes(
			requestedMode
		)
	) {
		throw new Error("Unsupported PostgreSQL SSL mode")
	}
	// A legacy self-signed database may explicitly use no-verify in any environment.
	// This disables only PostgreSQL server identity checks; transport stays encrypted.
	const developmentCompatibility = environment.DB_ALLOW_UNVERIFIED_TLS_IN_DEVELOPMENT === "true"
	if (developmentCompatibility && environment.NODE_ENV !== "development") {
		throw new Error("Unverified PostgreSQL TLS is limited to explicit development environments")
	}
	if (developmentCompatibility && requestedMode !== "require") {
		throw new Error("The development TLS exception requires DB_SSL_MODE=require")
	}
	const allowUnverifiedTls = requestedMode === "no-verify" || developmentCompatibility
	const developmentPlaintext =
		!allowUnverifiedTls &&
		local &&
		environment.NODE_ENV !== "production" &&
		(environment.DB_ALLOW_LOCAL_PLAINTEXT === "true" || requestedMode === "disable")
	// The production on-premise exception is restricted to this Compose service
	// (or loopback), with every opt-in required. Private IP ranges and hostname
	// suffixes are deliberately excluded so a remote URL cannot silently downgrade.
	const onPremisePlaintext =
		!allowUnverifiedTls &&
		(local || url.hostname === "postgres") &&
		environment.DEPLOYMENT_MODE === "onpremise" &&
		environment.DB_ALLOW_LOCAL_PLAINTEXT === "true" &&
		environment.DB_SSL_MODE === "disable"
	const localPlaintext = developmentPlaintext || onPremisePlaintext
	if (localPlaintext && ["host", "hostaddr", "port"].some(key => url.searchParams.has(key))) {
		throw new Error("PostgreSQL local plaintext cannot override its connection target")
	}
	if (!localPlaintext && ["disable", "allow", "prefer"].includes(requestedMode ?? "")) {
		throw new Error(
			"PostgreSQL requires certificate-verified TLS; plaintext requires explicit local development or private on-premise configuration"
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
					rejectUnauthorized: !allowUnverifiedTls,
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
