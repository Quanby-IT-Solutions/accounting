import assert from "node:assert/strict"
import { spawnSync } from "node:child_process"
import test from "node:test"
import { fileURLToPath } from "node:url"

import {
	createMemoryRateLimitStorage,
	rateLimitStorage,
	setAuthRateLimitStorage,
} from "../dist/rate-limit-storage.js"

const rule = { window: 60, max: 10 }

test("memory store allows max requests, refuses the next with retryAfter, and resets after a quiet window", async () => {
	let now = 1_000_000
	const store = createMemoryRateLimitStorage({ now: () => now })
	for (let i = 0; i < 10; i++)
		assert.deepEqual(await store.consume("ip|/sign-in/email", rule), {
			allowed: true,
			retryAfter: null,
		})
	const refused = await store.consume("ip|/sign-in/email", rule)
	assert.equal(refused.allowed, false)
	assert.equal(refused.retryAfter, 60)

	now += 30_000
	assert.equal(
		(await store.consume("ip|/sign-in/email", rule)).retryAfter,
		30,
		"a refused request does not restart the window"
	)
	now += 30_000
	assert.deepEqual(await store.consume("ip|/sign-in/email", rule), {
		allowed: true,
		retryAfter: null,
	})
	assert.equal((await store.consume("other", rule)).allowed, true, "keys are counted separately")
})

test("memory store drops the oldest keys at maxEntries", async () => {
	const store = createMemoryRateLimitStorage({ maxEntries: 2 })
	const one = { window: 60, max: 1 }
	await store.consume("a", one)
	await store.consume("b", one)
	await store.consume("c", one)
	assert.equal((await store.consume("a", one)).allowed, true, "a was evicted, so it starts again")
})

test("rateLimitStorage forwards to the registered store and back to memory on null", async () => {
	const calls = []
	setAuthRateLimitStorage({
		consume: async key => (calls.push(key), { allowed: false, retryAfter: 5 }),
	})
	assert.deepEqual(await rateLimitStorage.consume("k", rule), { allowed: false, retryAfter: 5 })
	setAuthRateLimitStorage(null)
	assert.deepEqual(await rateLimitStorage.consume("k", rule), { allowed: true, retryAfter: null })
	assert.deepEqual(calls, ["k"])
})

test("createAuth sets customStorage only after the hook is installed", () => {
	const script = `
		const { createAuth } = await import("../dist/index.js")
		const before = "customStorage" in createAuth().options.rateLimit
		const { installAuthRateLimitStorageHook, rateLimitStorage } = await import("../dist/rate-limit-storage.js")
		installAuthRateLimitStorageHook()
		const after = createAuth().options.rateLimit.customStorage === rateLimitStorage
		console.log(JSON.stringify({ before, after }))
	`
	const result = spawnSync(process.execPath, ["--input-type=module", "-e", script], {
		cwd: fileURLToPath(new URL(".", import.meta.url)),
		encoding: "utf8",
		env: {
			PATH: process.env.PATH,
			DATABASE_URL: "postgres://rate-limit-test@127.0.0.1:1/no_connection",
			BETTER_AUTH_SECRET: "rate-limit-storage-test-secret-0123456789abcdef",
			BETTER_AUTH_URL: "http://localhost:3000",
			BETTER_AUTH_TRUSTED_ORIGINS: "http://localhost:3001",
		},
	})
	assert.equal(result.status, 0, result.stderr)
	const line = result.stdout.trim().split("\n").at(-1)
	assert.deepEqual(JSON.parse(line), { before: false, after: true })
})
