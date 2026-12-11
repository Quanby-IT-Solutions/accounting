import { Logger } from "@nestjs/common"
import Redis, { type RedisOptions } from "ioredis"

import { REDIS_COUNTER_TIMEOUT_MS } from "./degradation-gate"
import type { RedisSettings } from "./redis-settings"

/** DI token for the shared Redis connection. Only provided when `REDIS_URL` is set. */
export const REDIS_CLIENT = Symbol("REDIS_CLIENT")

/**
 * Commands never queue while disconnected and give up after the counter
 * timeout, so a hung Redis can't hold a request (template PR #68). Reconnects
 * back off up to 5 s.
 */
export function redisClientOptions(keyPrefix: string): RedisOptions {
	return {
		keyPrefix: `${keyPrefix}:`,
		enableOfflineQueue: false,
		maxRetriesPerRequest: 1,
		commandTimeout: REDIS_COUNTER_TIMEOUT_MS,
		connectTimeout: 2_000,
		retryStrategy: attempt => Math.min(attempt * 200, 5_000),
		lazyConnect: false,
	}
}

export function createRedisClient(settings: RedisSettings & { url: string }): Redis {
	const logger = new Logger("Redis")
	const client = new Redis(settings.url, redisClientOptions(settings.keyPrefix))

	// Without an `error` listener ioredis emits an unhandled error and the
	// process exits. Logged once per loss; the stores log their own fallback.
	let reportedDown = false
	client.on("error", error => {
		if (reportedDown) return
		reportedDown = true
		logger.warn(`Redis connection error (${error.message}); counters fall back to this process`)
	})
	client.on("ready", () => {
		if (!reportedDown) return
		reportedDown = false
		logger.log("Redis connection restored")
	})
	return client
}
