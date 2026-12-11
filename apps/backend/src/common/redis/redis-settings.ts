/**
 * RED-1/RED-2: Redis is optional. Unset `REDIS_URL` (the default) means no
 * client, no module, and every counter stays in process memory as before.
 */
export interface RedisSettings {
	url: string | null
	keyPrefix: string
}

export const DEFAULT_REDIS_KEY_PREFIX = "qeinvoicing"

export function resolveRedisSettings(
	source: Readonly<Record<string, string | undefined>>
): RedisSettings {
	const url = source.REDIS_URL?.trim() || null
	const keyPrefix = source.REDIS_KEY_PREFIX?.trim() || DEFAULT_REDIS_KEY_PREFIX
	return { url, keyPrefix }
}
