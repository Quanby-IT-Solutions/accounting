import { createEnv } from "@t3-oss/env-nextjs"
import { z } from "zod/v4"

/**
 * Type-safe environment variable validation for Web App
 *
 * All environment variables are validated at build time to ensure the app
 * isn't built with invalid environment variables.
 */
export const env = createEnv({
	/**
	 * Shared variables - available on both client and server
	 */
	shared: {
		// Server Configuration
		NODE_ENV: z.enum(["development", "production", "test"]).default("development"),
	},

	/**
	 * Server-side environment variables
	 * These are only available on the server and will NOT be exposed to the client
	 */
	server: {
		API_BASE_URL: z.url().optional(),
		BACKEND_URL: z.url().optional(),
		API_VERSION: z.string().optional(),
		// DLV-4: verified app links. Unset (default) = /.well-known files answer 404.
		APP_LINK_ANDROID_PACKAGE: z.string().optional(),
		APP_LINK_ANDROID_SHA256_CERT_FINGERPRINTS: z.string().optional(),
		APP_LINK_IOS_APP_IDS: z.string().optional(),
	},

	/**
	 * Client-side environment variables
	 * These are exposed to the browser. Prefix them with `NEXT_PUBLIC_`.
	 */
	client: {
		// Public URLs
		NEXT_PUBLIC_APP_URL: z.url(),
		NEXT_PUBLIC_API_BASE_URL: z.url(),
		NEXT_PUBLIC_API_VERSION: z.string(),
	},

	/**
	 * Destructure all client variables from `process.env` to make sure they aren't
	 * tree-shaken away during the build process.
	 */
	runtimeEnv: {
		// Server Configuration
		NODE_ENV: process.env.NODE_ENV,
		API_BASE_URL: process.env.API_BASE_URL,
		BACKEND_URL: process.env.BACKEND_URL,
		API_VERSION: process.env.API_VERSION,
		APP_LINK_ANDROID_PACKAGE: process.env.APP_LINK_ANDROID_PACKAGE,
		APP_LINK_ANDROID_SHA256_CERT_FINGERPRINTS:
			process.env.APP_LINK_ANDROID_SHA256_CERT_FINGERPRINTS,
		APP_LINK_IOS_APP_IDS: process.env.APP_LINK_IOS_APP_IDS,

		// Client-side variables
		NEXT_PUBLIC_APP_URL: process.env.NEXT_PUBLIC_APP_URL,
		NEXT_PUBLIC_API_BASE_URL: process.env.NEXT_PUBLIC_API_BASE_URL,
		NEXT_PUBLIC_API_VERSION: process.env.NEXT_PUBLIC_API_VERSION,
	},

	/**
	 * Skip validation during CI or linting to prevent errors in non-build contexts
	 */
	skipValidation: !!process.env.CI || process.env.npm_lifecycle_event === "lint",
})
