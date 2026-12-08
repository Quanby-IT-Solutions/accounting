/**
 * OBS-4: OpenTelemetry export settings, read from `process.env` before
 * AppModule loads (instrumentation must patch http, express and pg first), so
 * before `env.config.ts` validation. A bad value warns and leaves export off;
 * it never throws, so a telemetry typo can't stop the backend.
 */
export interface OtelConfig {
	/** OTLP/HTTP base URL, e.g. `http://collector:4318`. Traces go to `/v1/traces`, metrics to `/v1/metrics`. */
	endpoint: string
	serviceName: string
}

export const DEFAULT_OTEL_SERVICE_NAME = "qeinvoicing-backend"

/** True only for `OTEL_ENABLED=true`. Read by main.ts's hook before anything else loads. */
export function isOtelEnabled(env: Readonly<Record<string, string | undefined>>): boolean {
	return env.OTEL_ENABLED?.trim().toLowerCase() === "true"
}

/** The export settings, or `undefined` when OpenTelemetry stays off. */
export function readOtelConfig(
	env: Readonly<Record<string, string | undefined>>,
	warn: (message: string) => void = message => console.warn(`[otel] ${message}`)
): OtelConfig | undefined {
	if (!isOtelEnabled(env)) return undefined

	// Signal paths are appended, so a trailing slash would give `//v1/traces`.
	const endpoint = env.OTEL_EXPORTER_OTLP_ENDPOINT?.trim().replace(/\/+$/, "")
	let usable = false
	if (endpoint) {
		try {
			const { protocol } = new URL(endpoint)
			usable = protocol === "http:" || protocol === "https:"
		} catch {
			usable = false
		}
	}
	if (!endpoint || !usable) {
		warn(
			"OTEL_ENABLED=true but OTEL_EXPORTER_OTLP_ENDPOINT is missing or not an http(s) URL. OpenTelemetry export stays off."
		)
		return undefined
	}
	return { endpoint, serviceName: env.OTEL_SERVICE_NAME?.trim() || DEFAULT_OTEL_SERVICE_NAME }
}
