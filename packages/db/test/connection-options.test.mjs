import assert from "node:assert/strict"
import { spawnSync } from "node:child_process"
import { mkdtempSync, rmSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import test from "node:test"
import { fileURLToPath } from "node:url"

import { databaseConnectionOptions } from "../dist/connection-options.js"

test("remote PostgreSQL verifies certificates by default, including sslmode=require", () => {
	for (const NODE_ENV of [undefined, "development", "test", "production"]) {
		for (const mode of ["require", "verify-ca", "verify-full", ""]) {
			const result = databaseConnectionOptions(
				`postgresql://db.example.test/books?application_name=books&sslmode=${mode}`,
				NODE_ENV ? { NODE_ENV } : {}
			)
			assert.equal(typeof result.ssl, "object")
			assert.equal(result.ssl.rejectUnauthorized, true)
			assert.equal(new URL(result.connectionString).searchParams.has("sslmode"), false)
			assert.equal(new URL(result.connectionString).searchParams.get("application_name"), "books")
		}
	}
})

test("explicit no-verify supports production self-signed databases while requiring encrypted TLS", () => {
	for (const NODE_ENV of [undefined, "development", "test", "production"]) {
		for (const host of ["db.example.test", "localhost"]) {
			for (const source of [
				{ query: "?sslmode=no-verify", environment: {} },
				{ query: "", environment: { DB_SSL_MODE: "no-verify" } },
				{ query: "", environment: { DRIZZLE_SSL_MODE: "no-verify" } },
			]) {
				const result = databaseConnectionOptions(`postgresql://${host}/books${source.query}`, {
					...(NODE_ENV === undefined ? {} : { NODE_ENV }),
					DB_ALLOW_LOCAL_PLAINTEXT: "true",
					...source.environment,
				})
				assert.deepEqual(result.ssl, { rejectUnauthorized: false })
				assert.equal(new URL(result.connectionString).searchParams.has("sslmode"), false)
			}
		}
	}
})

test("the highest-priority SSL mode controls verification and URL settings cannot override it", () => {
	const verified = databaseConnectionOptions(
		"postgresql://db.example.test/books?sslmode=no-verify",
		{
			NODE_ENV: "production",
			DB_SSL_MODE: "verify-full",
			DRIZZLE_SSL_MODE: "no-verify",
		}
	)
	assert.deepEqual(verified.ssl, { rejectUnauthorized: true })
	const compatible = databaseConnectionOptions(
		"postgresql://db.example.test/books?sslmode=disable&ssl=true&uselibpqcompat=true",
		{
			NODE_ENV: "production",
			DB_SSL_MODE: "no-verify",
			DRIZZLE_SSL_MODE: "verify-full",
		}
	)
	assert.deepEqual(compatible.ssl, { rejectUnauthorized: false })
	for (const key of ["sslmode", "ssl", "uselibpqcompat"]) {
		assert.equal(new URL(compatible.connectionString).searchParams.has(key), false)
	}
})

test("unverified TLS requires explicit development opt-in and keeps transport encryption enabled", () => {
	const optIn = {
		NODE_ENV: "development",
		DB_ALLOW_UNVERIFIED_TLS_IN_DEVELOPMENT: "true",
	}
	for (const host of ["db.example.test", "localhost"]) {
		for (const source of [
			{ query: "?sslmode=require", environment: {} },
			{ query: "", environment: { DB_SSL_MODE: "require" } },
			{ query: "", environment: { DRIZZLE_SSL_MODE: "require" } },
		]) {
			const result = databaseConnectionOptions(`postgresql://${host}/books${source.query}`, {
				...optIn,
				...source.environment,
			})
			assert.equal(typeof result.ssl, "object")
			assert.notEqual(result.ssl, false, "The exception must never disable TLS")
			assert.equal(result.ssl.rejectUnauthorized, false)
			assert.equal(new URL(result.connectionString).searchParams.has("sslmode"), false)
		}
	}
	const combined = databaseConnectionOptions("postgresql://localhost/books", {
		...optIn,
		DB_SSL_MODE: "require",
		DB_ALLOW_LOCAL_PLAINTEXT: "true",
	})
	assert.equal(typeof combined.ssl, "object")
	assert.equal(combined.ssl.rejectUnauthorized, false)
})

test("unverified TLS opt-in is rejected outside the exact development environment", () => {
	for (const NODE_ENV of [undefined, "", "test", "production", "Development"]) {
		for (const host of ["db.example.test", "localhost"]) {
			assert.throws(() =>
				databaseConnectionOptions(`postgresql://${host}/books?sslmode=require`, {
					...(NODE_ENV === undefined ? {} : { NODE_ENV }),
					DB_ALLOW_UNVERIFIED_TLS_IN_DEVELOPMENT: "true",
				})
			)
		}
	}
})

test("unverified TLS opt-in refuses modes other than require and respects mode precedence", () => {
	const optIn = {
		NODE_ENV: "development",
		DB_ALLOW_UNVERIFIED_TLS_IN_DEVELOPMENT: "true",
	}
	for (const mode of [
		undefined,
		"",
		"verify-ca",
		"verify-full",
		"disable",
		"allow",
		"prefer",
		"no-verify",
		"unknown",
	]) {
		const query = mode === undefined ? "" : `?sslmode=${mode}`
		assert.throws(() =>
			databaseConnectionOptions(`postgresql://db.example.test/books${query}`, optIn)
		)
	}
	assert.throws(() =>
		databaseConnectionOptions("postgresql://db.example.test/books?sslmode=require", {
			...optIn,
			DB_SSL_MODE: "verify-full",
		})
	)
	const required = databaseConnectionOptions("postgresql://db.example.test/books?sslmode=disable", {
		...optIn,
		DB_SSL_MODE: "require",
	})
	assert.equal(typeof required.ssl, "object")
	assert.equal(required.ssl.rejectUnauthorized, false)
})

test("truthy values other than the literal opt-in true do not weaken verification", () => {
	for (const flag of [undefined, "", "false", "1", "TRUE"]) {
		const result = databaseConnectionOptions("postgresql://db.example.test/books?sslmode=require", {
			NODE_ENV: "development",
			...(flag === undefined ? {} : { DB_ALLOW_UNVERIFIED_TLS_IN_DEVELOPMENT: flag }),
		})
		assert.equal(typeof result.ssl, "object")
		assert.equal(result.ssl.rejectUnauthorized, true)
	}
})

test("downgrades and production localhost plaintext are refused", () => {
	for (const mode of ["disable", "allow", "prefer"]) {
		assert.throws(
			() => databaseConnectionOptions(`postgresql://db.example.test/books?sslmode=${mode}`, {}),
			/verified TLS/
		)
		assert.throws(
			() =>
				databaseConnectionOptions(`postgresql://localhost/books?sslmode=${mode}`, {
					NODE_ENV: "production",
				}),
			/verified TLS/
		)
	}
	assert.equal(
		databaseConnectionOptions("postgresql://localhost/books", {}).ssl.rejectUnauthorized,
		true
	)
	assert.equal(
		databaseConnectionOptions("postgresql://localhost/books", { DB_ALLOW_LOCAL_PLAINTEXT: "true" })
			.ssl,
		false
	)
	assert.equal(
		databaseConnectionOptions("postgresql://db.example.test/books", {
			DB_ALLOW_LOCAL_PLAINTEXT: "true",
		}).ssl.rejectUnauthorized,
		true
	)
})

test("production on-premise plaintext requires all opt-ins and an exact local database hostname", () => {
	const optIn = {
		NODE_ENV: "production",
		DEPLOYMENT_MODE: "onpremise",
		DB_ALLOW_LOCAL_PLAINTEXT: "true",
		DB_SSL_MODE: "disable",
	}
	for (const host of ["postgres", "localhost", "127.0.0.1", "[::1]"]) {
		const result = databaseConnectionOptions(`postgresql://${host}/books?sslmode=require`, optIn)
		assert.equal(result.ssl, false)
		assert.equal(new URL(result.connectionString).searchParams.has("sslmode"), false)
	}
	for (const target of ["host", "hostaddr", "port"]) {
		assert.throws(
			() =>
				databaseConnectionOptions(
					`postgresql://postgres/books?${target}=remote.example.test`,
					optIn
				),
			/cannot override its connection target/
		)
	}
	for (const host of [
		"db.example.test",
		"192.168.1.10",
		"10.0.0.1",
		"postgres.example.test",
		"postgres.",
		"localhost.example.test",
	]) {
		assert.throws(
			() => databaseConnectionOptions(`postgresql://${host}/books`, optIn),
			/verified TLS/
		)
	}
	for (const [key, values] of Object.entries({
		DEPLOYMENT_MODE: [undefined, "", "cloud", "onprem", "Onpremise"],
		DB_ALLOW_LOCAL_PLAINTEXT: [undefined, "", "false", "1", "TRUE"],
	})) {
		for (const value of values) {
			const environment = { ...optIn }
			if (value === undefined) delete environment[key]
			else environment[key] = value
			for (const host of ["postgres", "localhost"]) {
				assert.throws(
					() => databaseConnectionOptions(`postgresql://${host}/books`, environment),
					/verified TLS/
				)
			}
		}
	}
})

test("on-premise plaintext requires the explicit DB_SSL_MODE source and cannot accept downgrade modes", () => {
	const optIn = {
		NODE_ENV: "production",
		DEPLOYMENT_MODE: "onpremise",
		DB_ALLOW_LOCAL_PLAINTEXT: "true",
	}
	for (const source of [
		{ query: "?sslmode=disable", environment: {} },
		{ query: "", environment: { DRIZZLE_SSL_MODE: "disable" } },
		{ query: "", environment: { DB_SSL_MODE: "allow" } },
		{ query: "", environment: { DB_SSL_MODE: "prefer" } },
	]) {
		assert.throws(
			() =>
				databaseConnectionOptions(`postgresql://postgres/books${source.query}`, {
					...optIn,
					...source.environment,
				}),
			/verified TLS/
		)
	}
	for (const DB_SSL_MODE of [undefined, "", "require", "verify-ca", "verify-full"]) {
		const result = databaseConnectionOptions("postgresql://postgres/books", {
			...optIn,
			...(DB_SSL_MODE === undefined ? {} : { DB_SSL_MODE }),
		})
		assert.deepEqual(result.ssl, { rejectUnauthorized: true })
	}
	assert.throws(
		() =>
			databaseConnectionOptions("postgresql://postgres/books", {
				...optIn,
				DB_SSL_MODE: "disable",
				DB_ALLOW_UNVERIFIED_TLS_IN_DEVELOPMENT: "true",
			}),
		/limited to explicit development/
	)
})

test("unknown PostgreSQL TLS modes are rejected regardless of source or deployment mode", () => {
	for (const DEPLOYMENT_MODE of ["cloud", "onpremise"]) {
		for (const source of [
			{ query: "?sslmode=unknown", environment: {} },
			{ query: "", environment: { DRIZZLE_SSL_MODE: "unknown" } },
			{ query: "", environment: { DB_SSL_MODE: "unknown" } },
		]) {
			assert.throws(
				() =>
					databaseConnectionOptions(`postgresql://postgres/books${source.query}`, {
						NODE_ENV: "production",
						DEPLOYMENT_MODE,
						DB_ALLOW_LOCAL_PLAINTEXT: "true",
						...source.environment,
					}),
				/Unsupported PostgreSQL SSL mode/
			)
		}
	}
})

test("on-premise Compose keeps the database private and overrides both backend database URLs", t => {
	const composeVersion = spawnSync("docker", ["compose", "version"], { encoding: "utf8" })
	if (composeVersion.error?.code === "ENOENT" || composeVersion.status !== 0) {
		t.skip("Docker Compose CLI is unavailable")
		return
	}
	const directory = mkdtempSync(join(tmpdir(), "db-compose-test-"))
	const root = fileURLToPath(new URL("../../../", import.meta.url))
	try {
		const envFile = join(directory, "empty.env")
		writeFileSync(envFile, "")
		const environment = {
			PATH: process.env.PATH,
			HOME: process.env.HOME,
			POSTGRES_PASSWORD: "test-only-url-safe-password-with-32-characters",
			ONPREM_DB_PASSWORD: "different-test-only-url-safe-app-password-32-characters",
			PADDLEOCR_TOKEN: "test-only-private-token-with-at-least-32-characters",
			APP_URL: "http://localhost:3001",
			BETTER_AUTH_SECRET: "test-only-auth-secret-with-at-least-32-characters",
		}
		const args = [
			"compose",
			"--project-name",
			"qaccounting-onprem-test",
			"--env-file",
			envFile,
			"-f",
			join(root, "docker-compose.yml"),
			"-f",
			join(root, "docker-compose.onprem.yml"),
			"config",
			"--no-env-resolution",
			"--format",
			"json",
		]
		const result = spawnSync("docker", args, { encoding: "utf8", env: environment })
		assert.equal(
			result.status,
			0,
			"Compose configuration must validate without reading service env files"
		)
		const config = JSON.parse(result.stdout)
		const { backend, postgres, web } = config.services
		const localUrl = new URL(backend.environment.DATABASE_URL)
		assert.equal(localUrl.hostname, "postgres")
		assert.equal(localUrl.port, "5432")
		assert.equal(localUrl.pathname, "/qaccounting")
		assert.equal(localUrl.username, "qaccounting")
		assert.equal(localUrl.password, environment.ONPREM_DB_PASSWORD)
		assert.equal(backend.environment.REALTIME_DATABASE_URL, backend.environment.DATABASE_URL)
		assert.equal(backend.environment.NODE_ENV, "production")
		assert.equal(backend.environment.DEPLOYMENT_MODE, "onpremise")
		assert.equal(backend.environment.DB_ALLOW_LOCAL_PLAINTEXT, "true")
		assert.equal(backend.environment.DB_SSL_MODE, "disable")
		assert.equal(backend.environment.DB_SSL_CA_FILE, "")
		assert.equal(backend.environment.DB_SSL_CA, "")
		assert.equal(backend.environment.DB_ALLOW_UNVERIFIED_TLS_IN_DEVELOPMENT, "false")
		assert.equal(backend.depends_on.postgres.condition, "service_healthy")
		assert.equal(backend.depends_on["ocr-worker"], undefined)
		assert.equal(web.environment.API_BASE_URL, "http://backend:3000/api")
		assert.equal(web.environment.DEPLOYMENT_MODE, "onpremise")
		assert.equal(web.build.args.NEXT_PUBLIC_APP_URL, environment.APP_URL)
		assert.equal(backend.environment.BETTER_AUTH_SECRET, environment.BETTER_AUTH_SECRET)
		assert.equal(backend.environment.FRONTEND_URL, environment.APP_URL)
		assert.equal(backend.environment.SMTP_HOST, "")
		assert.equal(backend.environment.EMAIL_USER, "")
		assert.equal(backend.environment.EMAIL_PASS, "")
		assert.deepEqual(config.services["ocr-worker"].command, ["python", "-m", "worker"])
		assert.ok(
			backend.volumes.some(
				volume => volume.source === "onprem-backend-files" && volume.target === "/data/files"
			)
		)
		assert.equal(postgres.image, "postgres:16-alpine")
		assert.equal(postgres.ports, undefined)
		assert.equal(postgres.environment.POSTGRES_PASSWORD, environment.POSTGRES_PASSWORD)
		assert.equal(postgres.environment.ONPREM_DB_PASSWORD, environment.ONPREM_DB_PASSWORD)
		assert.equal(postgres.environment.POSTGRES_HOST_AUTH_METHOD, "scram-sha-256")
		assert.ok(
			postgres.volumes.some(
				volume =>
					volume.source === "onprem-postgres-data" && volume.target === "/var/lib/postgresql/data"
			)
		)
		assert.ok(config.volumes["onprem-postgres-data"])
		for (const key of [
			"POSTGRES_PASSWORD",
			"ONPREM_DB_PASSWORD",
			"APP_URL",
			"BETTER_AUTH_SECRET",
		]) {
			const missingPassword = { ...environment }
			delete missingPassword[key]
			const invalid = spawnSync("docker", args, { encoding: "utf8", env: missingPassword })
			assert.notEqual(
				invalid.status,
				0,
				"A missing database password must reject the configuration"
			)
		}
	} finally {
		rmSync(directory, { recursive: true })
	}
})

test("provider CA is loaded and URL client certificates do not override verification", () => {
	const directory = mkdtempSync(join(tmpdir(), "db-tls-test-"))
	try {
		const path = join(directory, "ca.pem")
		writeFileSync(path, "test-provider-ca")
		const result = databaseConnectionOptions(
			`postgresql://db.example.test/books?sslrootcert=${encodeURIComponent(path)}&sslmode=require`,
			{}
		)
		assert.deepEqual(result.ssl, { rejectUnauthorized: true, ca: "test-provider-ca" })
		assert.equal(new URL(result.connectionString).searchParams.has("sslrootcert"), false)
	} finally {
		rmSync(directory, { recursive: true })
	}
})

test("custom migrations load packages/db/.env TLS settings before the shared client, like drizzle.config.ts", async () => {
	const { readFileSync } = await import("node:fs")
	const read = relative => readFileSync(fileURLToPath(new URL(relative, import.meta.url)), "utf8")
	const imports = source =>
		[...source.matchAll(/^import\s+(?:[^"']*from\s+)?["']([^"']+)["']/gm)].map(m => m[1])
	const runner = imports(read("../src/apply-custom-migrations.ts"))
	assert.equal(runner[0], "dotenv/config")
	assert.ok(runner.indexOf("dotenv/config") < runner.indexOf("./client.js"))
	assert.ok(imports(read("../drizzle.config.ts")).includes("dotenv/config"))
})
