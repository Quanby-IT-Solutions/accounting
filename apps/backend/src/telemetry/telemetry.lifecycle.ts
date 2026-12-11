import { Injectable, type OnApplicationShutdown } from "@nestjs/common"

import type { TelemetryHandle } from "./setup"

/**
 * OBS-4: flushes queued spans and metrics when the app closes. Registered in
 * app.module only with OTEL_ENABLED=true. The handle is read from globalThis so
 * this file doesn't load the OpenTelemetry packages itself.
 */
@Injectable()
export class TelemetryLifecycle implements OnApplicationShutdown {
	async onApplicationShutdown(): Promise<void> {
		const handle = (globalThis as Record<symbol, unknown>)[Symbol.for("quanby.telemetry")] as
			TelemetryHandle | undefined
		await handle?.shutdown()
	}
}
