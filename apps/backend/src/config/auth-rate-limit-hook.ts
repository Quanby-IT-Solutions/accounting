import { installAuthRateLimitStorageHook } from "@repo/auth/rate-limit-storage"

import { resolveRedisSettings } from "@/common/redis/redis-settings"

/**
 * RED-1: with REDIS_URL set, Better Auth counts sign-in limits through the
 * shared store that RedisModule registers. Imported in main.ts before anything
 * calls getAuth(). Unset (default) installs nothing, and Better Auth keeps its
 * own memory store exactly as before.
 */
if (resolveRedisSettings(process.env).url) installAuthRateLimitStorageHook()
