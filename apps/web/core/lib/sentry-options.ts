import { scrubErrorReport, scrubErrorReportBreadcrumb } from "@repo/observability"

/**
 * OBS-3: shared Sentry options for the browser, Node and edge runtimes. Read
 * only by the sentry.*.config.ts files, which load only when
 * NEXT_PUBLIC_SENTRY_ENABLED=true at build time. The literal
 * `process.env.NEXT_PUBLIC_*` reads are inlined by Next.js in that build.
 */
/* eslint-disable no-restricted-properties */
export function webSentryOptions() {
	if (process.env.NEXT_PUBLIC_SENTRY_ENABLED?.trim().toLowerCase() !== "true") return undefined
	const dsn = process.env.NEXT_PUBLIC_SENTRY_DSN?.trim()
	if (!dsn) {
		console.warn(
			"[sentry] NEXT_PUBLIC_SENTRY_ENABLED=true but NEXT_PUBLIC_SENTRY_DSN is missing. Sentry stays off."
		)
		return undefined
	}
	const rate = Number(process.env.NEXT_PUBLIC_SENTRY_TRACES_SAMPLE_RATE)
	return {
		dsn,
		environment: process.env.NEXT_PUBLIC_SENTRY_ENVIRONMENT?.trim() || process.env.NODE_ENV,
		// Errors only unless a 0..1 rate is set.
		tracesSampleRate: Number.isFinite(rate) && rate >= 0 && rate <= 1 ? rate : 0,
		// Never let the SDK attach cookies, IPs or headers itself; everything passes the scrubber.
		sendDefaultPii: false,
		beforeSend: scrubErrorReport,
		beforeBreadcrumb: scrubErrorReportBreadcrumb,
	}
}
