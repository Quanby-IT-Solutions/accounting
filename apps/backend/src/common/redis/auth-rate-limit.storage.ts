import { Logger } from "@nestjs/common"
import type Redis from "ioredis"

import {
	createMemoryRateLimitStorage,
	type AuthRateLimitStorage,
} from "@repo/auth/rate-limit-storage"

import { DegradationGate } from "./degradation-gate"

/**
 * RED-1: Better Auth's sign-in limits counted in the shared Redis, so a limit
 * of 10 per minute is 10 across all replicas. Registered by RedisModule only
 * when `REDIS_URL` is set.
 *
 * One Lua script per request keeps check-and-increment atomic across
 * replicas, with Better Auth's memory rule: an allowed request restarts the
 * window, a refused one does not (it only re-arms an expiry that was lost), and
 * the key expires once a full window passes with no allowed request.
 *
 * When Redis is slow (over 250 ms) or down, the request is counted in this
 * process instead, exactly as Better Auth counted before RED-1. It is never
 * failed or held (risky flow F4).
 *
 * KEYS[1] is the key, ARGV[1] the window in seconds, ARGV[2] the max.
 * Returns `{ count, ttlMs }`.
 */
export const AUTH_RATE_LIMIT_SCRIPT = `
local count = redis.call('INCR', KEYS[1])
local window = tonumber(ARGV[1]) * 1000
if count <= tonumber(ARGV[2]) then
  redis.call('PEXPIRE', KEYS[1], window)
  return { count, window }
end
local ttl = redis.call('PTTL', KEYS[1])
if ttl < 0 then
  redis.call('PEXPIRE', KEYS[1], window)
  ttl = window
end
return { count, ttl }
`

/** Below the client's `REDIS_KEY_PREFIX`, apart from the throttler's keys (RED-2). */
export const AUTH_RATE_LIMIT_NAMESPACE = "auth-rate-limit:"

type EvalClient = Pick<Redis, "eval">

export function createRedisAuthRateLimitStorage(
	client: EvalClient,
	options: { gate?: DegradationGate; fallback?: AuthRateLimitStorage } = {}
): AuthRateLimitStorage {
	const fallback = options.fallback ?? createMemoryRateLimitStorage()
	const gate =
		options.gate ??
		new DegradationGate({
			name: "Auth rate-limit store",
			logger: new Logger("AuthRateLimitStorage"),
		})

	return {
		consume: (key, rule) =>
			gate.run(
				async () => {
					const [count, ttl] = (await client.eval(
						AUTH_RATE_LIMIT_SCRIPT,
						1,
						`${AUTH_RATE_LIMIT_NAMESPACE}${key}`,
						String(rule.window),
						String(rule.max)
					)) as [number, number]
					return count <= rule.max
						? { allowed: true, retryAfter: null }
						: { allowed: false, retryAfter: Math.max(1, Math.ceil(ttl / 1000)) }
				},
				() => fallback.consume(key, rule)
			),
	}
}
