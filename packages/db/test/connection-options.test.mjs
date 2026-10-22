import assert from "node:assert/strict"
import { mkdtempSync, rmSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import test from "node:test"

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
