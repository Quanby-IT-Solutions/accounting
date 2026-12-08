import { Injectable, Logger } from "@nestjs/common"

import { hashAnalyticsId } from "./analytics-id"
import { getPosthogClient, POSTHOG_FLAG_TIMEOUT_MS } from "./posthog-client"

/**
 * OBS-5: server-evaluated feature flags for gradual rollouts. Every call
 * passes the code default, and that default is what returns when PostHog is
 * off (the default), slow, down or has no answer for the flag, within
 * POSTHOG_FLAG_TIMEOUT_MS. Add it to a module's providers where a flag is
 * needed; it needs no module of its own.
 */
@Injectable()
export class FeatureFlagsService {
	private readonly logger = new Logger(FeatureFlagsService.name)
	private readonly warned = new Set<string>()

	async isEnabled(key: string, userId: string, codeDefault = false): Promise<boolean> {
		const client = await getPosthogClient()
		if (!client) return codeDefault

		let timer: NodeJS.Timeout | undefined
		const timeout = new Promise<"timeout">(resolve => {
			timer = setTimeout(() => resolve("timeout"), POSTHOG_FLAG_TIMEOUT_MS)
		})
		try {
			const flags = await Promise.race([
				client.evaluateFlags(hashAnalyticsId("user", userId), { flagKeys: [key] }),
				timeout,
			])
			if (flags === "timeout") {
				this.warnOnce(key, `timed out after ${POSTHOG_FLAG_TIMEOUT_MS} ms`)
				return codeDefault
			}
			const value = flags.getFlag(key)
			return value === undefined ? codeDefault : value !== false
		} catch (error) {
			this.warnOnce(key, error instanceof Error ? error.message : "unknown error")
			return codeDefault
		} finally {
			clearTimeout(timer)
		}
	}

	// The user ID is never logged.
	private warnOnce(key: string, reason: string): void {
		if (this.warned.has(key)) return
		this.warned.add(key)
		this.logger.warn(`Feature flag "${key}" uses its code default: ${reason}`)
	}
}
