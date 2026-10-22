import assert from "node:assert/strict"
import { mkdtempSync, rmSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import test from "node:test"

import { databaseConnectionOptions } from "../dist/connection-options.js"

test("remote PostgreSQL always verifies certificates, including sslmode=require", () => {
	for (const mode of ["require", "verify-ca", "verify-full", ""]) {
		const result = databaseConnectionOptions(
			`postgresql://db.example.test/books?application_name=books&sslmode=${mode}`,
			{}
		)
		assert.equal(result.ssl.rejectUnauthorized, true)
		assert.equal(new URL(result.connectionString).searchParams.has("sslmode"), false)
		assert.equal(new URL(result.connectionString).searchParams.get("application_name"), "books")
	}
})

test("downgrades and production localhost plaintext are refused", () => {
	for (const mode of ["disable", "allow", "prefer", "no-verify"]) {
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
