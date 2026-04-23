import { createAuthClient } from "better-auth/react"
import { twoFactorClient } from "better-auth/client/plugins"

import { getAppUrl } from "@/core/lib/utils"

function getAuthBaseUrl() {
	const origin = typeof window === "undefined" ? getAppUrl() : window.location.origin
	return `${origin}/api/v1/auth`
}

/**
 * Better Auth client for React components.
 * Provides hooks like useSession, signIn, signOut, etc.
 *
 * Uses the Next.js same-origin API proxy so auth cookies are written for
 * the frontend domain in production.
 */
export const authClient = createAuthClient({
	baseURL: getAuthBaseUrl(),
	plugins: [
		twoFactorClient(),
	],
})
