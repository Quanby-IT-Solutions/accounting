export async function register() {
	await import("@/services/orpc/orpc-server")
	// OBS-3: Sentry only when enabled at build time; each runtime loads its own SDK build.
	// eslint-disable-next-line no-restricted-properties
	if (process.env.NEXT_PUBLIC_SENTRY_ENABLED?.trim().toLowerCase() === "true") {
		// eslint-disable-next-line no-restricted-properties
		if (process.env.NEXT_RUNTIME === "nodejs") await import("./sentry.server.config")
		// eslint-disable-next-line no-restricted-properties
		if (process.env.NEXT_RUNTIME === "edge") await import("./sentry.edge.config")
	}
}

/** OBS-3: server request errors. A no-op unless Sentry is enabled. */
export async function onRequestError(...args: unknown[]) {
	// eslint-disable-next-line no-restricted-properties
	if (process.env.NEXT_PUBLIC_SENTRY_ENABLED?.trim().toLowerCase() !== "true") return
	const Sentry = await import("@sentry/nextjs")
	Sentry.captureRequestError(...(args as Parameters<typeof Sentry.captureRequestError>))
}
