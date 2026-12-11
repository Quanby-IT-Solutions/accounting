import {
	Global,
	Inject,
	Module,
	type OnApplicationShutdown,
	type OnModuleInit,
} from "@nestjs/common"
import type Redis from "ioredis"

import { setAuthRateLimitStorage } from "@repo/auth/rate-limit-storage"

import { env } from "@/config/env.config"

import { createRedisAuthRateLimitStorage } from "./auth-rate-limit.storage"
import { resolveRedisSettings } from "./redis-settings"
import { createRedisClient, REDIS_CLIENT } from "./redis.provider"

/** Boot waits at most this long for the handshake; a Redis that never answers must not block startup. */
const REDIS_READY_WAIT_MS = 1_000

/**
 * RED-1: the shared Redis connection. app.module imports this module only
 * when `REDIS_URL` is set, so the default creates no client and logs nothing.
 */
@Global()
@Module({
	providers: [
		{
			provide: REDIS_CLIENT,
			useFactory: () => {
				const settings = resolveRedisSettings(
					env as unknown as Readonly<Record<string, string | undefined>>
				)
				if (!settings.url) throw new Error("RedisModule is registered only when REDIS_URL is set")
				return createRedisClient({ ...settings, url: settings.url })
			},
		},
	],
	exports: [REDIS_CLIENT],
})
export class RedisModule implements OnModuleInit, OnApplicationShutdown {
	constructor(@Inject(REDIS_CLIENT) private readonly client: Redis) {}

	async onModuleInit(): Promise<void> {
		// Better Auth runs outside Nest; hand it the shared store. The store falls
		// back per request, so registering before the handshake is safe.
		setAuthRateLimitStorage(createRedisAuthRateLimitStorage(this.client))

		const client = this.client
		if (client.status === "ready" || client.status === "end") return
		await new Promise<void>(resolve => {
			const finish = () => {
				clearTimeout(timer)
				client.off("ready", finish)
				resolve()
			}
			const timer = setTimeout(finish, REDIS_READY_WAIT_MS)
			client.once("ready", finish)
		})
	}

	/** Runs after the HTTP server stops accepting requests. */
	async onApplicationShutdown(): Promise<void> {
		setAuthRateLimitStorage(null)
		if (this.client.status === "end") return
		try {
			await this.client.quit()
		} catch {
			this.client.disconnect()
		}
	}
}
