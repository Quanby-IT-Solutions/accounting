/* eslint-disable no-restricted-properties */
import type { NextConfig } from "next"
import { existsSync } from "node:fs"
import { dirname, resolve } from "node:path"
import { fileURLToPath } from "node:url"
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

export default config
