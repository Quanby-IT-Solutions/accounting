/* eslint-disable no-restricted-properties */
import type { NextConfig } from "next"
import { existsSync } from "node:fs"
import { dirname, resolve } from "node:path"
import { fileURLToPath } from "node:url"
import { config as loadEnv } from "dotenv"

import { env } from "./env"

loadEnv()

const webAppDir = dirname(fileURLToPath(import.meta.url))
const sharedDbEnvPath = resolve(webAppDir, "../../packages/db/.env")
if (!process.env.DATABASE_URL && existsSync(sharedDbEnvPath)) {
	loadEnv({ path: sharedDbEnvPath })
}

function resolveBackendApiV1Base() {
	const rawBase =
		env.API_BASE_URL ?? env.NEXT_PUBLIC_API_BASE_URL ?? env.BACKEND_URL ?? "http://localhost:3001"

	const base = rawBase.replace(/\/+$/, "")
	const version = (env.API_VERSION ?? env.NEXT_PUBLIC_API_VERSION ?? "v1").replace(/^\/+|\/+$/g, "")

	if (/\/api\/v\d+$/i.test(base)) return base
	if (/\/api$/i.test(base)) return `${base}/${version}`
	return `${base}/api/${version}`
}

/** @type {import("next").NextConfig} */
const config: NextConfig = {
	typedRoutes: true,
	distDir: process.env.NEXT_DIST_DIR || ".next",
	output: "standalone",
	devIndicators: false,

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
		webpackMemoryOptimizations: true,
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

	async rewrites() {
		const backendApiV1Base = resolveBackendApiV1Base()
		return [
			{
				source: "/api/v1/:path*",
				destination: `${backendApiV1Base}/:path*`,
			},
		]
	},
}

export default config
