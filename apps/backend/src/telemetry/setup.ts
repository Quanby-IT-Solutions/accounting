import { diag, DiagLogLevel, metrics } from "@opentelemetry/api"
import { setGlobalErrorHandler } from "@opentelemetry/core"
import { OTLPMetricExporter } from "@opentelemetry/exporter-metrics-otlp-http"
import { OTLPTraceExporter } from "@opentelemetry/exporter-trace-otlp-http"
import { registerInstrumentations } from "@opentelemetry/instrumentation"
import { ExpressInstrumentation } from "@opentelemetry/instrumentation-express"
import { HttpInstrumentation } from "@opentelemetry/instrumentation-http"
import { IORedisInstrumentation } from "@opentelemetry/instrumentation-ioredis"
import { NestInstrumentation } from "@opentelemetry/instrumentation-nestjs-core"
import { PgInstrumentation } from "@opentelemetry/instrumentation-pg"
import { PinoInstrumentation } from "@opentelemetry/instrumentation-pino"
import { resourceFromAttributes } from "@opentelemetry/resources"
import { MeterProvider, PeriodicExportingMetricReader } from "@opentelemetry/sdk-metrics"
import {
	AlwaysOnSampler,
	BatchSpanProcessor,
	ParentBasedSampler,
} from "@opentelemetry/sdk-trace-base"
import { NodeTracerProvider } from "@opentelemetry/sdk-trace-node"

import type { OtelConfig } from "@/config/otel-config"

import { ScrubbingSpanExporter } from "./scrubbing-span-exporter"

const METRIC_EXPORT_INTERVAL_MS = 10_000
/** Shutdown waits at most this long for a final flush, well inside Docker's 10 s stop grace period. */
const SHUTDOWN_FLUSH_LIMIT_MS = 3_000
/** A down collector is reported at most once per minute (OBS-4 acceptance). */
export const EXPORT_FAILURE_LOG_INTERVAL_MS = 60_000

/** Load balancers poll health continuously; it would dominate traces. */
const isHealthCheck = (url: string | undefined) => /^\/api\/v\d+\/health(?:[/?]|$)/.test(url ?? "")

export interface TelemetryHandle {
	shutdown(): Promise<void>
}

/** Collapses export errors into one warning per interval. Exported for its spec. */
export function rateLimitedWarn(
	warn: (message: string) => void,
	intervalMs = EXPORT_FAILURE_LOG_INTERVAL_MS,
	now: () => number = Date.now
): (error: unknown) => void {
	let lastAt = Number.NEGATIVE_INFINITY
	let suppressed = 0
	return error => {
		const at = now()
		if (at - lastAt < intervalMs) {
			suppressed += 1
			return
		}
		const extra = suppressed ? ` (${suppressed} more since the last warning)` : ""
		lastAt = at
		suppressed = 0
		const reason = error instanceof Error ? error.message : String(error)
		warn(
			`export failed: ${reason}${extra}. Spans and metrics are dropped while the collector is unreachable.`
		)
	}
}

export async function settleWithin(
	work: Promise<unknown>,
	limitMs: number,
	onTimeout: () => void
): Promise<void> {
	let timer: NodeJS.Timeout | undefined
	const limit = new Promise<"timeout">(resolve => {
		timer = setTimeout(() => resolve("timeout"), limitMs)
		timer.unref()
	})
	const outcome = await Promise.race([
		work.then(
			() => "done" as const,
			() => "done" as const
		),
		limit,
	])
	clearTimeout(timer)
	if (outcome === "timeout") onTimeout()
}

/**
 * Starts the process's OpenTelemetry providers. Export is batched, so a slow
 * or unreachable collector never holds a request. Never throws.
 */
export function setupTelemetry(
	config: OtelConfig,
	warn: (message: string) => void = message => console.warn(`[otel] ${message}`)
): TelemetryHandle | undefined {
	try {
		const reportExportFailure = rateLimitedWarn(warn)
		setGlobalErrorHandler(reportExportFailure)
		// The OTLP exporters report failures through diag as well; route them the same way.
		diag.setLogger(
			{
				error: (message: string) => reportExportFailure(new Error(message)),
				warn: () => undefined,
				info: () => undefined,
				debug: () => undefined,
				verbose: () => undefined,
			},
			DiagLogLevel.ERROR
		)

		const resource = resourceFromAttributes({ "service.name": config.serviceName })
		const meterProvider = new MeterProvider({
			resource,
			readers: [
				new PeriodicExportingMetricReader({
					exporter: new OTLPMetricExporter({ url: `${config.endpoint}/v1/metrics` }),
					exportIntervalMillis: METRIC_EXPORT_INTERVAL_MS,
				}),
			],
		})
		metrics.setGlobalMeterProvider(meterProvider)

		const tracerProvider = new NodeTracerProvider({
			resource,
			sampler: new ParentBasedSampler({ root: new AlwaysOnSampler() }),
			spanProcessors: [
				new BatchSpanProcessor(
					new ScrubbingSpanExporter(new OTLPTraceExporter({ url: `${config.endpoint}/v1/traces` }))
				),
			],
		})
		tracerProvider.register()

		registerInstrumentations({
			tracerProvider,
			meterProvider,
			instrumentations: [
				new HttpInstrumentation({
					ignoreIncomingRequestHook: request => isHealthCheck(request.url),
				}),
				new ExpressInstrumentation(),
				new NestInstrumentation(),
				// Bind values are never recorded: enhancedDatabaseReporting stays off.
				new PgInstrumentation({ enhancedDatabaseReporting: false }),
				new IORedisInstrumentation({ dbStatementSerializer: command => command }),
				// trace_id and span_id on JSON log lines (LOG_FORMAT=json); logs are not shipped.
				new PinoInstrumentation({ disableLogSending: true }),
			],
		})

		return {
			shutdown: () =>
				settleWithin(
					Promise.all([tracerProvider.shutdown(), meterProvider.shutdown()]),
					SHUTDOWN_FLUSH_LIMIT_MS,
					() =>
						warn(
							`shutdown flush did not finish within ${SHUTDOWN_FLUSH_LIMIT_MS} ms; queued telemetry was dropped.`
						)
				),
		}
	} catch (error) {
		warn(
			`setup failed (${error instanceof Error ? error.message : String(error)}). OpenTelemetry export stays off.`
		)
		return undefined
	}
}
