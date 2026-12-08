import {
	AUTH_RATE_LIMIT_NAMESPACE,
	AUTH_RATE_LIMIT_SCRIPT,
	createRedisAuthRateLimitStorage,
} from "./auth-rate-limit.storage"
import { DegradationGate } from "./degradation-gate"

/** Evaluates AUTH_RATE_LIMIT_SCRIPT's logic against an in-memory map, the way Redis would. */
function fakeRedis() {
	const keys = new Map<string, { count: number; expiresAt: number | null }>()
	let now = 0
	const calls: string[] = []
	return {
		calls,
		advance: (ms: number) => (now += ms),
		eval: jest.fn(
			async (script: string, _n: number, key: string, windowSeconds: string, max: string) => {
				expect(script).toBe(AUTH_RATE_LIMIT_SCRIPT)
				calls.push(key)
				let entry = keys.get(key)
				if (entry?.expiresAt !== null && entry && now >= entry.expiresAt) entry = undefined
				entry = { count: (entry?.count ?? 0) + 1, expiresAt: entry?.expiresAt ?? null }
				keys.set(key, entry)
				const windowMs = Number(windowSeconds) * 1000
				if (entry.count <= Number(max)) {
					entry.expiresAt = now + windowMs
					return [entry.count, windowMs]
				}
				if (entry.expiresAt === null) entry.expiresAt = now + windowMs
				return [entry.count, entry.expiresAt - now]
			}
		),
	}
}

const quietGate = () =>
	new DegradationGate({ name: "test", logger: { warn: jest.fn(), log: jest.fn() } })
const rule = { window: 60, max: 10 }

describe("createRedisAuthRateLimitStorage (RED-1)", () => {
	it("shares one count between two replicas: the 11th sign-in attempt is refused", async () => {
		const redis = fakeRedis()
		const replicaA = createRedisAuthRateLimitStorage(redis as never, { gate: quietGate() })
		const replicaB = createRedisAuthRateLimitStorage(redis as never, { gate: quietGate() })
		const results = []
		for (let i = 0; i < 11; i++)
			results.push(await (i % 2 ? replicaB : replicaA).consume("203.0.113.9/sign-in/email", rule))
		expect(results.slice(0, 10).every(r => r.allowed)).toBe(true)
		expect(results[10]).toEqual({ allowed: false, retryAfter: 60 })
		expect(redis.calls[0]).toBe(`${AUTH_RATE_LIMIT_NAMESPACE}203.0.113.9/sign-in/email`)
	})

	it("expires the key with the window", async () => {
		const redis = fakeRedis()
		const store = createRedisAuthRateLimitStorage(redis as never, { gate: quietGate() })
		for (let i = 0; i < 11; i++) await store.consume("k", rule)
		redis.advance(60_000)
		await expect(store.consume("k", rule)).resolves.toEqual({ allowed: true, retryAfter: null })
	})

	it("counts in this process when Redis hangs, answering within 250 ms", async () => {
		const hung = { eval: jest.fn(() => new Promise(() => undefined)) }
		const warn = jest.fn()
		const store = createRedisAuthRateLimitStorage(hung as never, {
			gate: new DegradationGate({
				name: "Auth rate-limit store",
				logger: { warn, log: jest.fn() },
			}),
		})
		const started = Date.now()
		await expect(store.consume("k", { window: 60, max: 1 })).resolves.toEqual({
			allowed: true,
			retryAfter: null,
		})
		expect(Date.now() - started).toBeLessThan(400)
		// Within the cool-down Redis isn't tried again, and the memory store keeps counting.
		await expect(store.consume("k", { window: 60, max: 1 })).resolves.toMatchObject({
			allowed: false,
		})
		expect(hung.eval).toHaveBeenCalledTimes(1)
		expect(warn).toHaveBeenCalledTimes(1)
	})
})
