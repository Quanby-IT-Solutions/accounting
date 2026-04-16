import "dotenv/config"

import type { NextConfig } from "next"

import "./env"

function resolveBackendApiV1Base() {
	const rawBase =
		process.env.API_BASE_URL ??
		process.env.NEXT_PUBLIC_API_BASE_URL ??
		process.env.BACKEND_URL ??
		"http://localhost:3001"

	const base = rawBase.replace(/\/+$/, "")
	const version = (process.env.API_VERSION ?? process.env.NEXT_PUBLIC_API_VERSION ?? "v1").replace(
		/^\/+|\/+$/g,
		"",
	)

	if (/\/api\/v\d+$/i.test(base)) return base
	if (/\/api$/i.test(base)) return `${base}/${version}`
	return `${base}/api/${version}`
}

/** @type {import("next").NextConfig} */
const config: NextConfig = {
	typedRoutes: true,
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
	reactCompiler: true,

	// devIndicators: {
	// 	position: "bottom-right",
	// },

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
