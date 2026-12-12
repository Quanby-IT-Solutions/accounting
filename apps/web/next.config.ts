/* eslint-disable no-restricted-properties */
import type { NextConfig } from "next"
import { existsSync } from "node:fs"
import { createRequire } from "node:module"
import { dirname, resolve } from "node:path"
import { fileURLToPath } from "node:url"
import type * as SentryNextjs from "@sentry/nextjs"
import { config as loadEnv } from "dotenv"

import "./env"

loadEnv()

const webAppDir = dirname(fileURLToPath(import.meta.url))
const sharedDbEnvPath = resolve(webAppDir, "../../packages/db/.env")
if (!process.env.DATABASE_URL && existsSync(sharedDbEnvPath)) {
	loadEnv({ path: sharedDbEnvPath })
}

/** @type {import("next").NextConfig} */
const config: NextConfig = {
	typedRoutes: true,
	distDir: process.env.NEXT_DIST_DIR || ".next",
	output: "standalone",
	devIndicators: false,
	// Engine.IO uses /socket.io/; redirecting its upgrade/polling requests breaks
	// the transport before the external rewrite can forward it.
	skipTrailingSlashRedirect: true,

	/** Enables hot reloading for local packages without a build step */
	transpilePackages: [
		"@repo/auth",
		"@repo/backend",
		"@repo/contracts",
		"@repo/db",
		"@t3-oss/env-core",
		"@t3-oss/env-nextjs",
	],

	typescript: { ignoreBuildErrors: true },
	experimental: {
		agentUpgrade: "security",
		// The persisted dev chunk graph can make Fast Refresh reload continuously after a restart.
		turbopackFileSystemCacheForDev: false,
		webpackMemoryOptimizations: true,
	},
	// Allow a clean production verification build on hosts with limited disk space.
	webpack(webpackConfig) {
		if (process.env.NEXT_DISABLE_WEBPACK_CACHE === "1") webpackConfig.cache = false
		return webpackConfig
	},

	// The Node Next.js server proxies both Engine.IO HTTP requests and WebSocket
	// upgrades through external rewrites. Keep browser cookies on the app origin.
	// Production ALB/nginx should route /socket.io/* directly to the backend.
	async rewrites() {
		const fallback =
			process.env.NODE_ENV === "production" ? "http://backend:3000" : "http://localhost:3000"
		const upstream = new URL(process.env.SOCKET_IO_UPSTREAM ?? process.env.API_BASE_URL ?? fallback)
		if (!["http:", "https:"].includes(upstream.protocol)) {
			throw new Error("SOCKET_IO_UPSTREAM must be an HTTP or HTTPS backend URL")
		}
		// Engine.IO uses one HTTP path; namespaces travel in the socket protocol.
		// Keep its trailing slash even when the optional source path is empty.
		return [{ source: "/socket.io/:path*", destination: `${upstream.origin}/socket.io/` }]
	},

	// devIndicators: {
	// 	position: "bottom-right",
	// },

	async headers() {
		return [
			{
				source: "/:path*",
				headers: [
					{ key: "X-Content-Type-Options", value: "nosniff" },
					{ key: "X-Frame-Options", value: "SAMEORIGIN" },
					{ key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
					{
						key: "Content-Security-Policy",
						value: "object-src 'none'; base-uri 'self'; frame-ancestors 'self'; form-action 'self'",
					},
				],
			},
		]
	},
}

/** True only when a build-time flag is exactly "true". */
const buildFlag = (value: string | undefined) => value?.trim().toLowerCase() === "true"

/**
 * OBS-3/OBS-5: append a browser-only module to Next.js's app entry, after its
 * own instrumentation-client.ts. Used only for opt-in SDKs, so the default
 * build and client bundle are unchanged.
 */
function withClientEntry(nextConfig: NextConfig, file: string): NextConfig {
	const clientEntry = resolve(webAppDir, file)
	const previousWebpack = nextConfig.webpack
	return {
		...nextConfig,
		webpack(webpackConfig, context) {
			const result = previousWebpack ? previousWebpack(webpackConfig, context) : webpackConfig
			if (context.isServer) return result
			const originalEntry = result.entry
			result.entry = async () => {
				const entries = await (typeof originalEntry === "function"
					? originalEntry()
					: originalEntry)
				const mainApp = entries["main-app"]
				if (Array.isArray(mainApp) && !mainApp.includes(clientEntry)) mainApp.push(clientEntry)
				else if (mainApp && Array.isArray(mainApp.import) && !mainApp.import.includes(clientEntry))
					mainApp.import.push(clientEntry)
				return entries
			}
			return result
		},
	}
}

/**
 * OBS-5: with NEXT_PUBLIC_POSTHOG_ENABLED=true and a token at build time, add
 * posthog.client.ts to the browser entry and proxy /ingest to PostHog, so
 * events stay same-origin. Otherwise nothing changes and /ingest is a 404.
 */
function withOptionalPosthog(nextConfig: NextConfig): NextConfig {
	if (
		!buildFlag(process.env.NEXT_PUBLIC_POSTHOG_ENABLED) ||
		!process.env.NEXT_PUBLIC_POSTHOG_TOKEN?.trim()
	)
		return nextConfig
	const host = new URL(process.env.NEXT_PUBLIC_POSTHOG_HOST?.trim() || "https://us.i.posthog.com")
	// PostHog Cloud serves its static assets from a sibling host.
	const assets = host.hostname.endsWith(".i.posthog.com")
		? `https://${host.hostname.replace(/\.i\.posthog\.com$/, "-assets.i.posthog.com")}`
		: host.origin
	const previousRewrites = nextConfig.rewrites
	return withClientEntry(
		{
			...nextConfig,
			async rewrites() {
				const previous = previousRewrites ? await previousRewrites() : []
				const ingest = [
					{ source: "/ingest/static/:path*", destination: `${assets}/static/:path*` },
					{ source: "/ingest/:path*", destination: `${host.origin}/:path*` },
				]
				return Array.isArray(previous)
					? [...ingest, ...previous]
					: { ...previous, beforeFiles: [...ingest, ...(previous.beforeFiles ?? [])] }
			},
		},
		"posthog.client.ts"
	)
}

/**
 * OBS-3: with NEXT_PUBLIC_SENTRY_ENABLED=true at build time, wrap the config
 * with Sentry's build plugin and add sentry.client.config.ts to the browser
 * entry. Otherwise the exported config is `config` itself, so the build and
 * the client bundle are unchanged. Source maps are uploaded only when
 * SENTRY_AUTH_TOKEN is set, and deleted after upload so they are never served.
 */
function withOptionalSentry(nextConfig: NextConfig): NextConfig {
	if (!buildFlag(process.env.NEXT_PUBLIC_SENTRY_ENABLED)) return nextConfig
	const { withSentryConfig } = createRequire(import.meta.url)(
		"@sentry/nextjs"
	) as typeof SentryNextjs
	const authToken = process.env.SENTRY_AUTH_TOKEN?.trim() || undefined
	return withSentryConfig(withClientEntry(nextConfig, "sentry.client.config.ts"), {
		org: process.env.SENTRY_ORG,
		project: process.env.SENTRY_PROJECT,
		authToken,
		silent: !process.env.CI,
		sourcemaps: { disable: !authToken, deleteSourcemapsAfterUpload: true },
		telemetry: false,
	})
}

export default withOptionalSentry(withOptionalPosthog(config))
