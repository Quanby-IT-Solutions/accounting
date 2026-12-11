import type Redis from "ioredis"

import { withTimeout } from "./degradation-gate"

/** RED-2: health must answer within 1 s even when Redis is blackholed. */
export const REDIS_HEALTH_TIMEOUT_MS = 500

export async function checkRedis(
	client: Pick<Redis, "ping">
): Promise<{ status: "up" | "down"; message?: string }> {
	try {
		await withTimeout(client.ping(), REDIS_HEALTH_TIMEOUT_MS)
		return { status: "up" }
	} catch (error) {
		return {
			status: "down",
			message: error instanceof Error ? error.message : "redis check failed",
		}
	}
}
