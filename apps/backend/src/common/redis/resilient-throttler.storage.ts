import { Logger } from "@nestjs/common"
import { ThrottlerStorageService, type ThrottlerStorage } from "@nestjs/throttler"

import { DegradationGate } from "./degradation-gate"

type ThrottlerStorageRecord = Awaited<ReturnType<ThrottlerStorage["increment"]>>

/**
 * RED-2: API-4's throttler counted in the shared Redis, so 600 per minute is
 * 600 across all replicas. Used only when both `THROTTLE_ENABLED=true` and
 * `REDIS_URL` are set.
 *
 * Redis must never fail or hold a request (template PR #68: the unwrapped
 * Redis store turned a Redis outage into 500s on every route). Each call is
 * bounded at 250 ms; on a timeout or error the request is counted in this
 * process instead (Nest's own in-memory store, what API-4 uses without Redis),
 * and Redis is skipped for the cool-down (risky flow F4).
 */
export class ResilientThrottlerStorage implements ThrottlerStorage {
	constructor(
		private readonly shared: ThrottlerStorage,
		private readonly fallback: ThrottlerStorage = new ThrottlerStorageService(),
		private readonly gate = new DegradationGate({
			name: "Throttle store",
			logger: new Logger("ResilientThrottlerStorage"),
		})
	) {}

	increment(
		key: string,
		ttl: number,
		limit: number,
		blockDuration: number,
		throttlerName: string
	): Promise<ThrottlerStorageRecord> {
		return this.gate.run(
			() => this.shared.increment(key, ttl, limit, blockDuration, throttlerName),
			() => this.fallback.increment(key, ttl, limit, blockDuration, throttlerName)
		)
	}
}
