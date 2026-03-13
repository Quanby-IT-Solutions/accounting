import "dotenv/config"

import type { NextConfig } from "next"

import "./env"

/** @type {import("next").NextConfig} */
const config: NextConfig = {
	typedRoutes: true,
	output: "standalone",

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

	devIndicators: {
		position: "bottom-right",
	},

	async rewrites() {
		return [
			{
				source: "/api/v1/:path*",
				destination: "http://localhost:3000/api/v1/:path*",
			},
		]
	},
}

export default config