import { Injectable, type OnApplicationShutdown } from "@nestjs/common"

import { shutdownPosthogClient } from "./posthog-client"

/** OBS-5: flushes queued analytics on shutdown. Registered only with POSTHOG_ENABLED=true. */
@Injectable()
export class AnalyticsLifecycle implements OnApplicationShutdown {
	async onApplicationShutdown(): Promise<void> {
		await shutdownPosthogClient()
	}
}
