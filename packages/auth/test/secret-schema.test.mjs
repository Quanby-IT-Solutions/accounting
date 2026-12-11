import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import test from "node:test"

import {
	authSecretSchema,
	checkAuthSecret,
	classifyAuthSecret,
	enforceAuthSecretPolicy,
	isAuthSecretEnforced,
} from "../dist/secret-schema.js"

const REAL = "q6x4Gm0Jp2rS8wT1vY5zA7bC9dE3fH6kL0nP2rT4vX8=" // 44 chars, like openssl rand -base64 32
const SHORT = "only-twenty-chars-xx"
const PLACEHOLDERS = [
	"default-secret-for-testing-change-in-production",
	"Replace-Me-with-a-long-random-value-of-32-chars",
	"CHANGEME-CHANGEME-CHANGEME-CHANGEME-CHANGEME",
	"your-secret-here-your-secret-here-your-secret",
	"<generate with openssl rand -base64 32>",
]

test("classifies missing, placeholder, short and ok secrets", () => {
	assert.equal(classifyAuthSecret(undefined), "missing")
	assert.equal(classifyAuthSecret("   "), "missing")
	for (const value of PLACEHOLDERS) assert.equal(classifyAuthSecret(value), "placeholder", value)
	assert.equal(classifyAuthSecret(SHORT), "short")
	assert.equal(classifyAuthSecret(REAL), "ok")
})

test("enforce mode is on only for exactly true", () => {
	assert.equal(isAuthSecretEnforced({}), false)
	assert.equal(isAuthSecretEnforced({ AUTH_SECRET_ENFORCE: "false" }), false)
	assert.equal(isAuthSecretEnforced({ AUTH_SECRET_ENFORCE: "1" }), false)
	assert.equal(isAuthSecretEnforced({ AUTH_SECRET_ENFORCE: "true" }), true)
	assert.equal(isAuthSecretEnforced({ AUTH_SECRET_ENFORCE: " TRUE " }), true)
})

test("default mode only warns, for every problem", () => {
	for (const value of [undefined, SHORT, ...PLACEHOLDERS]) {
		const result = checkAuthSecret(value, false)
		assert.equal(result.level, "warn", String(value))
		assert.match(result.message, /openssl rand -base64 32/)
		assert.match(result.message, /AUTH_SECRET_ENFORCE=true/)
		if (value) assert.ok(!result.message.includes(value), "never prints the value")
	}
	assert.deepEqual(checkAuthSecret(REAL, false), { status: "ok", level: "none" })
})

test("enforce mode is fatal for missing or placeholder and warns for short", () => {
	assert.equal(checkAuthSecret(undefined, true).level, "fatal")
	for (const value of PLACEHOLDERS) {
		const result = checkAuthSecret(value, true)
		assert.equal(result.level, "fatal")
		assert.ok(!result.message.includes(value))
	}
	assert.equal(checkAuthSecret(SHORT, true).level, "warn")
	assert.equal(checkAuthSecret(REAL, true).level, "none")
})

test("the policy warns once per process and exits 1 only when fatal", () => {
	const logs = []
	const logger = { warn: m => logs.push(["warn", m]), error: m => logs.push(["error", m]) }
	const exits = []
	const exit = code => {
		exits.push(code)
		throw new Error("exit")
	}

	assert.equal(enforceAuthSecretPolicy({ BETTER_AUTH_SECRET: REAL }, logger, exit).level, "none")
	assert.deepEqual(logs, [], "a real secret logs nothing")

	enforceAuthSecretPolicy({ BETTER_AUTH_SECRET: PLACEHOLDERS[0] }, logger, exit)
	enforceAuthSecretPolicy({ BETTER_AUTH_SECRET: SHORT }, logger, exit)
	assert.equal(logs.filter(([level]) => level === "warn").length, 1, "one warning per process")
	assert.deepEqual(exits, [])

	assert.throws(
		() => enforceAuthSecretPolicy({ BETTER_AUTH_SECRET: PLACEHOLDERS[0], AUTH_SECRET_ENFORCE: "true" }, logger, exit),
		/exit/
	)
	assert.deepEqual(exits, [1])
	assert.equal(logs.at(-1)[0], "error")
	assert.ok(!logs.at(-1)[1].includes(PLACEHOLDERS[0]))
})

test("the template's strict schema is available but not wired into the env schemas", () => {
	assert.equal(authSecretSchema.safeParse(REAL).success, true)
	assert.equal(authSecretSchema.safeParse(PLACEHOLDERS[0]).success, false)
	const auth = readFileSync(new URL("../src/config.ts", import.meta.url), "utf8")
	const backend = readFileSync(new URL("../../../apps/backend/src/config/env.config.ts", import.meta.url), "utf8")
	for (const source of [auth, backend]) assert.match(source, /BETTER_AUTH_SECRET: z\.string\(\),/)
})

test("both env schemas declare AUTH_SECRET_ENFORCE and the backend checks before it listens", () => {
	const auth = readFileSync(new URL("../src/config.ts", import.meta.url), "utf8")
	const env = readFileSync(new URL("../../../apps/backend/src/config/env.config.ts", import.meta.url), "utf8")
	const bootstrap = readFileSync(new URL("../../../apps/backend/src/bootstrap.ts", import.meta.url), "utf8")
	for (const source of [auth, env]) assert.match(source, /AUTH_SECRET_ENFORCE: z\.string\(\)\.optional\(\)/)
	assert.match(bootstrap, /from "@repo\/auth\/secret-schema"/)
	assert.ok(bootstrap.indexOf("enforceAuthSecretPolicy(") < bootstrap.indexOf("await createApplication()"), "checked before the app is created")
})
