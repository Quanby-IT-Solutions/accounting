/**
 * OBS-4: OpenTelemetry traces and metrics over OTLP. Loaded by
 * `config/telemetry-hook.ts` only when `OTEL_ENABLED=true`, before AppModule
 * loads http, express and pg; otherwise no OpenTelemetry package is loaded.
 */
import { readOtelConfig } from "@/config/otel-config"
import { setupTelemetry, type TelemetryHandle } from "@/telemetry/setup"

const config = readOtelConfig(process.env)
const handle: TelemetryHandle | undefined = config ? setupTelemetry(config) : undefined
if (handle) {
	;(globalThis as Record<symbol, unknown>)[Symbol.for("quanby.telemetry")] = handle
	console.log(
		`[otel] exporting traces and metrics for ${config!.serviceName} to ${config!.endpoint}`
	)
}
