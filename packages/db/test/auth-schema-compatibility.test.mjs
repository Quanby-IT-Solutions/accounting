import assert from "node:assert/strict"
import { execFileSync } from "node:child_process"
import test from "node:test"
import { getTableColumns } from "drizzle-orm"

import { twoFactors } from "../dist/schema.js"

test("two-factor schema includes the verification and lockout state required by Better Auth", () => {
	const columns = getTableColumns(twoFactors)
	for (const name of ["verified", "failedVerificationCount", "lockedUntil"]) {
		assert.ok(columns[name], `Missing Better Auth two-factor field: ${name}`)
	}
	assert.equal(columns.verified.name, "verified")
	assert.equal(columns.verified.columnType, "PgBoolean")
	assert.equal(columns.verified.default, true, "Existing 2FA enrollments must remain verified")
	assert.equal(columns.failedVerificationCount.name, "failed_verification_count")
	assert.equal(columns.failedVerificationCount.columnType, "PgInteger")
	assert.equal(columns.failedVerificationCount.default, 0)
	assert.equal(columns.lockedUntil.name, "locked_until")
	assert.equal(columns.lockedUntil.columnType, "PgTimestamp")
	assert.equal(columns.lockedUntil.notNull, false)
})

test("real auth initializes and serves anonymous readiness/session requests without database access", () => {
	// Use a separate process with only dummy auth configuration. No .env file is
	// loaded, and every database or network connection is rejected before I/O.
	const probe = `
		import assert from "node:assert/strict"
		import { mock } from "node:test"
		import net from "node:net"
		import pg from "pg"

		let connectionAttempts = 0
		const rejectConnection = () => {
			connectionAttempts++
			throw new Error("Auth readiness/session probe attempted database or network access")
		}
		mock.method(pg.Pool.prototype, "connect", rejectConnection)
		mock.method(pg.Client.prototype, "connect", rejectConnection)
		mock.method(net.Socket.prototype, "connect", rejectConnection)
		mock.method(globalThis, "fetch", rejectConnection)

		try {
			const { createAuth } = await import("../../auth/dist/config.js")
			const auth = createAuth()
			const ready = await auth.handler(new Request("http://localhost:3000/auth/ok"))
			assert.equal(ready.status, 200)
			assert.deepEqual(await ready.json(), { ok: true })
			const session = await auth.handler(new Request("http://localhost:3000/auth/get-session"))
			assert.equal(session.status, 200)
			assert.equal(await session.json(), null)
			assert.equal(connectionAttempts, 0)
		} finally {
			mock.restoreAll()
		}
	`
	assert.doesNotThrow(() =>
		execFileSync(process.execPath, ["--input-type=module", "-"], {
			cwd: new URL("./", import.meta.url),
			input: probe,
			timeout: 15_000,
			stdio: ["pipe", "pipe", "pipe"],
			env: {
				NODE_ENV: "test",
				DATABASE_URL: "postgresql://test:test@127.0.0.1:1/auth_schema_test?sslmode=disable",
				BETTER_AUTH_SECRET: "test-only-auth-secret-1234567890123456789012345",
				BETTER_AUTH_TRUSTED_ORIGINS: "http://localhost:3001,http://localhost:3000",
				BETTER_AUTH_TELEMETRY: "false",
			},
		})
	)
})
