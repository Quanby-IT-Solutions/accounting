import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import test from "node:test"

import { AUTH_HOOKS_KEY, authRequestContext, createJsonAuthLogger, installStructuredAuthLogging } from "../dist/auth-logger.js"
import { safeDatabaseError, withSafeDatabaseErrors } from "../dist/safe-database-errors.js"

function drizzleFailure() {
	const cause = Object.assign(new Error('duplicate key value violates unique constraint "users_email_unique"'), { code: "23505" })
	return Object.assign(
		new Error('Failed query: select * from "verifications" where "identifier" = $1\nparams: reset-token-abc123,owner@client.test', { cause }),
		{ name: "DrizzleQueryError", params: ["reset-token-abc123", "owner@client.test"] }
	)
}

test("a forced database failure is logged with its code and request ID, without SQL values", async () => {
	const adapter = withSafeDatabaseErrors({
		findOne: async () => {
			throw drizzleFailure()
		},
		id: "drizzle",
	})
	assert.equal(adapter.id, "drizzle")
	const lines = []
	const logger = createJsonAuthLogger(line => lines.push(JSON.parse(line)))
	await authRequestContext.run({ requestId: "req-auth-0001" }, async () => {
		try {
			await adapter.findOne()
		} catch (error) {
			logger.log("error", "Failed to sign in: params: reset-token-abc123", error)
		}
	})
	assert.equal(lines.length, 1)
	const [line] = lines
	assert.equal(line.requestId, "req-auth-0001")
	assert.equal(line.context, "BetterAuth")
	assert.equal(line.error.code, "23505")
	assert.equal(line.error.name, "DrizzleQueryError")
	const text = JSON.stringify(line)
	assert.ok(!text.includes("reset-token-abc123"), text)
	assert.ok(!text.includes("owner@client.test"), text)
	assert.ok(text.includes("params: [redacted]"))
})

test("credential, session and contact values never appear in auth log details", () => {
	const lines = []
	const logger = createJsonAuthLogger(line => lines.push(line))
	logger.log("error", "Password reset failed", {
		token: "reset-token-xyz",
		password: "hunter2-hunter2",
		session_token: "session-abc",
		email: "buyer@client.test",
		phone: "09171234567",
		reason: "expired",
	})
	const [line] = lines
	for (const secret of ["reset-token-xyz", "hunter2-hunter2", "session-abc", "buyer@client.test", "09171234567"]) {
		assert.ok(!line.includes(secret), secret)
	}
	assert.ok(line.includes('"reason":"expired"'))
	assert.equal(JSON.parse(line).requestId, undefined, "outside a request there is no ID")
})

test("safeDatabaseError keeps name, code and SQL, and drops values", () => {
	const safe = safeDatabaseError(drizzleFailure())
	assert.equal(safe.name, "DrizzleQueryError")
	assert.equal(safe.code, "23505")
	assert.match(safe.message, /where "identifier" = \$1/)
	assert.ok(!safe.message.includes("owner@client.test"))
	assert.equal(safe.params, undefined)
	assert.equal(safeDatabaseError("plain"), "plain")
})

test("config.ts reads the hooks from the same global key, and only when installed", () => {
	const config = readFileSync(new URL("../src/config.ts", import.meta.url), "utf8")
	assert.ok(config.includes(`Symbol.for("${AUTH_HOOKS_KEY.description}")`))
	assert.match(config, /\.\.\.\(structuredLogging \? \{ logger: structuredLogging\.logger \} : \{\}\)/)
	assert.doesNotMatch(config, /^import[^\n]*(auth-logger|safe-database-errors)/m, "no new imports in config.ts")
	delete globalThis[AUTH_HOOKS_KEY]
	installStructuredAuthLogging(() => {})
	assert.equal(typeof globalThis[AUTH_HOOKS_KEY].logger.log, "function")
	delete globalThis[AUTH_HOOKS_KEY]
})
