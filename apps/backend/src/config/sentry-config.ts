/**
 * OBS-3: backend Sentry settings, read from `process.env` before AppModule
 * loads (Sentry must patch http and express first), so before env.config.ts
 * validation. A bad value warns and leaves Sentry off; it never throws.
 */
export interface SentryConfig {
	dsn: string
	environment: string
	tracesSampleRate: number
}

type Env = Readonly<Record<string, string | undefined>>

/** True only for `SENTRY_ENABLED=true`. */
export function isSentryEnabled(env: Env): boolean {
	return env.SENTRY_ENABLED?.trim().toLowerCase() === "true"
}

/** A DSN Sentry can parse: `https://<key>@<host>/<project>`. */
export function isParseableDsn(dsn: string): boolean {
	try {
		const url = new URL(dsn)
		return (
			(url.protocol === "https:" || url.protocol === "http:") &&
			url.username.length > 0 &&
			/\/\d+$/.test(url.pathname)
		)
	} catch {
		return false
	}
}

/** `SENTRY_TRACES_SAMPLE_RATE` as 0..1; anything else is 0 (errors only). */
export function parseSampleRate(raw: string | undefined): number {
	const rate = Number(raw)
	return raw?.trim() && Number.isFinite(rate) && rate >= 0 && rate <= 1 ? rate : 0
}

export function readSentryConfig(
	env: Env,
	warn: (message: string) => void = message => console.warn(`[sentry] ${message}`)
): SentryConfig | undefined {
	if (!isSentryEnabled(env)) return undefined
	const dsn = env.SENTRY_DSN?.trim()
	if (!dsn || !isParseableDsn(dsn)) {
		warn("SENTRY_ENABLED=true but SENTRY_DSN is missing or not a valid DSN. Sentry stays off.")
		return undefined
	}
	return {
		dsn,
		environment: env.SENTRY_ENVIRONMENT?.trim() || env.NODE_ENV?.trim() || "development",
		tracesSampleRate: parseSampleRate(env.SENTRY_TRACES_SAMPLE_RATE),
	}
}
