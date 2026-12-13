import { Module, type MiddlewareConsumer, type NestModule } from "@nestjs/common"
import { ConfigModule } from "@nestjs/config"
import { APP_FILTER, APP_GUARD, APP_INTERCEPTOR, APP_PIPE } from "@nestjs/core"
import { ScheduleModule } from "@nestjs/schedule"
import { ThrottlerGuard, ThrottlerModule } from "@nestjs/throttler"
import { ThrottlerStorageRedisService } from "@nest-lab/throttler-storage-redis"
import { AuthModule } from "@thallesp/nestjs-better-auth"
import type Redis from "ioredis"
import { LoggerModule } from "nestjs-pino"
import { ZodSerializerInterceptor, ZodValidationPipe } from "nestjs-zod"

import { getAuth } from "@repo/auth"

import { AnalyticsLifecycle } from "@/common/analytics/analytics.lifecycle"
import { isPosthogEnabled } from "@/common/analytics/posthog-config"
import { HttpExceptionFilter } from "@/common/filters/http-exception.filter"
import { SentryExceptionFilter } from "@/common/filters/sentry-exception.filter"
import { CollectionRealtimeInterceptor } from "@/common/interceptors/collection-realtime.interceptor"
import { IdempotencyInterceptor } from "@/common/interceptors/idempotency.interceptor"
import { RealtimeModule } from "@/common/realtime/realtime.module"
import { resolveRedisSettings } from "@/common/redis/redis-settings"
import { RedisModule } from "@/common/redis/redis.module"
import { REDIS_CLIENT } from "@/common/redis/redis.provider"
import { ResilientThrottlerStorage } from "@/common/redis/resilient-throttler.storage"
import { FreshActorGuard } from "@/common/security/fresh-actor.guard"
import { WorkspaceContextMiddleware } from "@/common/security/workspace-context"
import { buildThrottlerOptions, resolveThrottleSettings } from "@/common/throttle/throttle.config"
import { OcrModule } from "@/modules/ocr/ocr.module"
import { S3Module } from "@/modules/s3/s3.module"
import { UploadModule } from "@/modules/upload/upload.module"
import { MobileVersionMiddleware } from "@/modules/v1/mobile-app/mobile-version.middleware"
import { V1Module } from "@/modules/v1/v1.module"
import { TelemetryLifecycle } from "@/telemetry/telemetry.lifecycle"

import { ORPCCommonModule } from "./common/orpc/orpc.module"
import { env } from "./config/env.config"
import { isOtelEnabled } from "./config/otel-config"
import {
	buildPinoHttpOptions,
	resolveLogFormat,
	resolveLogLevel,
} from "./config/pino-logger.config"
import { isSentryEnabled } from "./config/sentry-config"

// API-4: resolved once; disabled (default) registers neither the module nor the guard.
const throttle = resolveThrottleSettings(
	env as unknown as Readonly<Record<string, string | undefined>>
)
// RED-1: unset REDIS_URL (default) registers no Redis module and creates no client.
const redis = resolveRedisSettings(env as unknown as Readonly<Record<string, string | undefined>>)

@Module({
	imports: [
		// Core configuration
		ConfigModule.forRoot({
			isGlobal: true,
			envFilePath: ".env",
			load: [() => env],
		}),
		ScheduleModule.forRoot(),
		...(redis.url ? [RedisModule] : []),
		...(throttle.enabled
			? [
					redis.url
						? // RED-2: shared counters in Redis, falling back to memory per request.
							ThrottlerModule.forRootAsync({
								inject: [REDIS_CLIENT],
								useFactory: (client: Redis) => ({
									...buildThrottlerOptions(throttle),
									storage: new ResilientThrottlerStorage(new ThrottlerStorageRedisService(client)),
								}),
							})
						: ThrottlerModule.forRoot(buildThrottlerOptions(throttle)),
				]
			: []),
		// OBS-1: only with LOG_FORMAT=json. Routes `new Logger(...)` calls through pino.
		// autoLogging is off; the slot ③ middleware writes the one request line.
		...(resolveLogFormat(env.LOG_FORMAT) === "json"
			? [
					LoggerModule.forRoot({
						pinoHttp: buildPinoHttpOptions({
							level: resolveLogLevel(env.LOG_LEVEL),
							autoLogging: false,
						}),
					}),
				]
			: []),
		// Authentication (controllers disabled - we register versioned routes in setupBetterAuth)
		AuthModule.forRoot({ auth: getAuth(), disableControllers: true }),
		// oRPC setup
		ORPCCommonModule,
		// Realtime gateway + emitters
		RealtimeModule,
		// Versioned modules
		V1Module,
		// S3 and File Upload
		S3Module,
		UploadModule,
		OcrModule,
	],
	providers: [
		// Global providers
		{ provide: APP_GUARD, useClass: FreshActorGuard },
		{
			provide: APP_PIPE,
			useClass: ZodValidationPipe,
		},
		{
			provide: APP_INTERCEPTOR,
			useClass: ZodSerializerInterceptor,
		},
		{
			provide: APP_INTERCEPTOR,
			useClass: CollectionRealtimeInterceptor,
		},
		{
			provide: APP_INTERCEPTOR,
			useClass: IdempotencyInterceptor,
		},
		{
			provide: APP_FILTER,
			// OBS-3: same slot; the Sentry subclass reports 5xx, then renders identically.
			useClass: isSentryEnabled(process.env) ? SentryExceptionFilter : HttpExceptionFilter,
		},
		// Slot ⑪ (API-4): appended after the existing guard, only when enabled.
		...(throttle.enabled ? [{ provide: APP_GUARD, useClass: ThrottlerGuard }] : []),
		// OBS-4: flushes spans and metrics on shutdown, only with OTEL_ENABLED=true.
		...(isOtelEnabled(process.env) ? [TelemetryLifecycle] : []),
		// OBS-5: flushes queued analytics on shutdown, only with POSTHOG_ENABLED=true.
		...(isPosthogEnabled(process.env) ? [AnalyticsLifecycle] : []),
	],
})
export class AppModule implements NestModule {
	configure(consumer: MiddlewareConsumer) {
		// Named wildcard (path-to-regexp v8): what Nest auto-converted "*" to,
		// without its LegacyRouteConverter warning at every start.
		consumer.apply(WorkspaceContextMiddleware).forRoutes("{*path}")
		// REL-8: 426 on writes from a mobile build below MOBILE_MIN_VERSION_*; unset = no-op (today).
		consumer.apply(MobileVersionMiddleware).forRoutes("{*path}")
	}
}
