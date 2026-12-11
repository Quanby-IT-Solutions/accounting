/**
 * OBS-3: Sentry error reporting. Loaded by `config/sentry-hook.ts` only when
 * `SENTRY_ENABLED=true`, before AppModule loads http and express; otherwise
 * no Sentry package is loaded.
 *
 * Errors only by default (`SENTRY_TRACES_SAMPLE_RATE=0`). Every event and
 * breadcrumb passes the shared redaction rules before it leaves (risky flow
 * F7). With OTEL_ENABLED=true as well, OpenTelemetry owns the tracer provider
 * (telemetry.ts) and Sentry skips its own OpenTelemetry setup.
 */
import * as Sentry from "@sentry/nestjs"

import { scrubErrorReport, scrubErrorReportBreadcrumb } from "@repo/observability"

import { isOtelEnabled } from "@/config/otel-config"
import { readSentryConfig } from "@/config/sentry-config"

const config = readSentryConfig(process.env)
if (config) {
	Sentry.init({
		dsn: config.dsn,
		environment: config.environment,
		release: process.env.SENTRY_RELEASE?.trim() || undefined,
		tracesSampleRate: config.tracesSampleRate,
		sendDefaultPii: false,
		skipOpenTelemetrySetup: isOtelEnabled(process.env),
		beforeSend: event => scrubErrorReport(event),
		beforeSendTransaction: event => scrubErrorReport(event),
		beforeBreadcrumb: breadcrumb => scrubErrorReportBreadcrumb(breadcrumb),
	})
	console.log(`[sentry] reporting server errors for environment ${config.environment}`)
}
