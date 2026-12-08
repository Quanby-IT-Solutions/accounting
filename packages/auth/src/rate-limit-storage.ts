/**
 * RED-1: storage for Better Auth's own rate limiter (sign-in limits).
 *
 * Better Auth counts in process memory by default, so with several backend
 * replicas a limit of N becomes N per replica. When `REDIS_URL` is set, the
 * backend installs the hook below before its first `getAuth()`, and `config.ts`
 * hands `rateLimitStorage` to Better Auth as `customStorage`. Without the hook
 * (default, the CLI, every test) `config.ts` sets no `customStorage`, and Better
 * Auth limits exactly as before.
 *
 * The binding is late: `getAuth()` runs while the backend's root module is
 * still being imported, before the Redis connection exists. Until the backend
 * registers its Redis storage with `setAuthRateLimitStorage()`, calls go to a
 * process-local memory store with Better Auth's own rule: an allowed request
 * restarts the window, a refused one does not, and the count resets once a
 * full window passes with no allowed request.
 *
 * This package does not depend on Redis; the backend builds the Redis storage
 * (`apps/backend/src/common/redis/auth-rate-limit.storage.ts`).
 */

/**
 * Better Auth 1.7's `BetterAuthRateLimitStorage` contract (`@better-auth/core`),
 * declared here because `better-auth` doesn't re-export it. `window` is in
 * seconds; `retryAfter` is the seconds until a refused key frees up.
 */
export interface AuthRateLimitStorage {
	consume(
		key: string,
		rule: { window: number; max: number }
	): Promise<{ allowed: boolean; retryAfter: number | null }>
}

const DEFAULT_MAX_ENTRIES = 100_000

interface WindowEntry {
	count: number
	/** Epoch ms at which the window closes: `window` seconds after the last allowed request. */
	expiresAt: number
}

/**
 * Process-local store. Expired entries are pruned on each new key, and the
 * oldest entries are dropped at `maxEntries`, so a flood of distinct keys
 * can't grow the map without bound.
 */
export function createMemoryRateLimitStorage(options?: {
	maxEntries?: number
	now?: () => number
}): AuthRateLimitStorage {
	const maxEntries = options?.maxEntries ?? DEFAULT_MAX_ENTRIES
	const now = options?.now ?? Date.now
	const entries = new Map<string, WindowEntry>()

	const prune = (at: number) => {
		for (const [key, entry] of entries) {
			if (at >= entry.expiresAt) entries.delete(key)
		}
		for (const key of entries.keys()) {
			if (entries.size < maxEntries) break
			entries.delete(key)
		}
	}

	return {
		async consume(key, rule) {
			const at = now()
			const current = entries.get(key)

			if (current && at < current.expiresAt) {
				if (current.count >= rule.max) {
					return {
						allowed: false,
						retryAfter: Math.max(1, Math.ceil((current.expiresAt - at) / 1000)),
					}
				}
				current.count += 1
				current.expiresAt = at + rule.window * 1000
				return { allowed: true, retryAfter: null }
			}

			entries.delete(key)
			prune(at)
			entries.set(key, { count: 1, expiresAt: at + rule.window * 1000 })
			return { allowed: true, retryAfter: null }
		},
	}
}

let registered: AuthRateLimitStorage | null = null
const fallback = createMemoryRateLimitStorage()

/**
 * Register the shared storage, or pass `null` to go back to the process-local
 * store (the backend does this on shutdown, before Redis closes).
 */
export function setAuthRateLimitStorage(storage: AuthRateLimitStorage | null): void {
	registered = storage
}

/** Forwards to the registered storage on every call, or the memory store until one is registered. */
export const rateLimitStorage: AuthRateLimitStorage = {
	consume: (key, rule) => (registered ?? fallback).consume(key, rule),
}

/** Read by `config.ts` from `globalThis`, because tests load that file with a fixed import list. */
export const AUTH_RATE_LIMIT_STORAGE_HOOK = Symbol.for("quanby.auth.rate-limit-storage")

/**
 * Make `createAuth()` pass `rateLimitStorage` as Better Auth's `customStorage`.
 * The backend calls this only when `REDIS_URL` is set, before anything calls
 * `getAuth()`. Idempotent.
 */
export function installAuthRateLimitStorageHook(): void {
	;(globalThis as Record<symbol, unknown>)[AUTH_RATE_LIMIT_STORAGE_HOOK] = rateLimitStorage
}
