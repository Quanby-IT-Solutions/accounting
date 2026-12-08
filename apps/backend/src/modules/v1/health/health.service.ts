import { Inject, Injectable, Optional } from "@nestjs/common"
import { sql } from "drizzle-orm"
import type Redis from "ioredis"

import { db } from "@/common/database/database.client"
import { checkRedis } from "@/common/redis/redis-health"
import { REDIS_CLIENT } from "@/common/redis/redis.provider"
import type { V1Outputs } from "@/config/contract-types"
import { env } from "@/config/env.config"

type HealthCheck = V1Outputs["health"]["check"]

@Injectable()
export class HealthService {
	// RED-2: provided only when REDIS_URL is set; health never waits on Redis for more than 500 ms.
	constructor(@Optional() @Inject(REDIS_CLIENT) private readonly redis?: Redis) {}

	async check(): Promise<HealthCheck> {
		// System information
		const now = new Date()
		const uptime = Number(process.uptime().toFixed(3))
		const version = process.env.npm_package_version ?? "0.0.0"
		const environment = env.NODE_ENV

		// Health checks
		const [database, redis] = await Promise.all([
			this.checkDatabase(),
			this.redis ? checkRedis(this.redis) : undefined,
		])

		const status = database.status === "up" ? "ok" : "error"

		// API-2: HEALTH_DETAILS=minimal keeps only what consumers read; same HTTP status.
		if (env.HEALTH_DETAILS?.trim().toLowerCase() === "minimal") {
			return {
				status,
				timestamp: now.toISOString(),
				checks: { database: { status: database.status } },
			}
		}

		return {
			status,
			timestamp: now.toISOString(),
			uptime,
			version,
			environment,
			moduleSchema: env.QCAS_MODULE_SCHEMA_STATUS,
			checks: {
				database,
				// RED-2: only with REDIS_URL; a Redis outage never changes the overall status.
				...(redis ? { redis } : {}),
			},
		}
	}

	private async checkDatabase(): Promise<HealthCheck["checks"]["database"]> {
		try {
			await db.execute(sql`select 1`)
			return { status: "up" }
		} catch (error: unknown) {
			return {
				status: "down",
				message: (error as Error)?.message ?? "database check failed",
			}
		}
	}
}
