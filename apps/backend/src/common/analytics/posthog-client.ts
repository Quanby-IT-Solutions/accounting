import { Logger } from "@nestjs/common"
import type { PostHog } from "posthog-node"

import { scrubEventProperties } from "@repo/observability"

import { readPosthogConfig } from "./posthog-config"

/** A flag evaluation never costs a request more than this (OBS-5: code default within 500 ms). */
export const POSTHOG_FLAG_TIMEOUT_MS = 400

let client: Promise<PostHog | null> | undefined

/**
 * The process's one PostHog client, created on first use, or `null` when
 * analytics is off. posthog-node is imported only when enabled, so the
 * default loads nothing and makes no network call.
 */
export function getPosthogClient(): Promise<PostHog | null> {
	client ??= (async () => {
		const config = readPosthogConfig(process.env, message => new Logger("PostHog").warn(message))
		if (!config) return null
		const { PostHog } = await import("posthog-node")
		return new PostHog(config.token, {
			host: config.host,
			...(config.secretKey ? { secretKey: config.secretKey } : {}),
			featureFlagsRequestTimeoutMs: POSTHOG_FLAG_TIMEOUT_MS,
			disableGeoip: true,
			before_send: event =>
				event
					? {
							...event,
							properties: event.properties
								? scrubEventProperties(event.properties)
								: event.properties,
						}
					: event,
		})
	})()
	return client
}

/** Flushes queued events on shutdown; a no-op when analytics never started. */
export async function shutdownPosthogClient(): Promise<void> {
	const current = await client
	await current?.shutdown(2_000)
}

/** Test hook. */
export function resetPosthogClientForTests(): void {
	client = undefined
}
