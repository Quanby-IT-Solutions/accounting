import { isOtelEnabled } from "./otel-config"

/**
 * OBS-4: OTEL_ENABLED=true loads ../telemetry, which must patch http, express
 * and pg before AppModule imports them. Unset (default) loads no OpenTelemetry
 * package at all. A plain require keeps the import conditional.
 */
if (isOtelEnabled(process.env)) require("../telemetry")
