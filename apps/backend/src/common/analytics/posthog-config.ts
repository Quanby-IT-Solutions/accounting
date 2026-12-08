/**
 * OBS-5: backend PostHog settings. Off unless POSTHOG_ENABLED=true and a
 * token are set; a flag without a token warns and stays off. Read from
 * process.env so services can check it without importing env.config.
 */
export interface PosthogConfig {
	token: string
	host: string
	secretKey?: string
}

type Env = Readonly<Record<string, string | undefined>>

export const DEFAULT_POSTHOG_HOST = "https://us.i.posthog.com"

export function isPosthogEnabled(env: Env): boolean {
	return env.POSTHOG_ENABLED?.trim().toLowerCase() === "true"
}

export function readPosthogConfig(
	env: Env,
	warn: (message: string) => void = message => console.warn(`[posthog] ${message}`)
): PosthogConfig | undefined {
	if (!isPosthogEnabled(env)) return undefined
	const token = env.POSTHOG_TOKEN?.trim()
	if (!token) {
		warn("POSTHOG_ENABLED=true but POSTHOG_TOKEN is not set. Analytics and feature flags stay off.")
		return undefined
	}
	const secretKey = env.POSTHOG_FEATURE_FLAGS_SECRET_KEY?.trim()
	return {
		token,
		host: env.POSTHOG_HOST?.trim() || DEFAULT_POSTHOG_HOST,
		...(secretKey ? { secretKey } : {}),
	}
}
