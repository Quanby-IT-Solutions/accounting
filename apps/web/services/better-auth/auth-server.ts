import { cache } from "react"

import { type AuthSession } from "@repo/auth"

import { getCookieHeader } from "@/core/lib/cookie-utils"

import { getAuthUrl } from "./lib/utils"

/**
 * Get current user session from backend.
 *
 * Proxies request to backend's /get-session endpoint with cookie forwarding.
 * Returns session data if authenticated, null otherwise.
 *
 * @returns Promise<AuthSession | null> - The session data or null
 */
export const getSession = cache(async (): Promise<AuthSession | null> => {
	try {
		const cookieHeader = await getCookieHeader()

		const response = await fetch(`${getAuthUrl()}/get-session`, {
			headers: {
				"Content-Type": "application/json",
				"cookie": cookieHeader,
			},
			cache: "no-store",
		})

		if (!response.ok) {
			return null
		}

		const session = await response.json()
		
		console.log("Session from backend:", JSON.stringify(session, null, 2))
		
		return session
	} catch (error) {
		console.error("Failed to fetch session:", error)
		// Return null instead of throwing to prevent app crash
		// This allows the app to work in unauthenticated state
		return null
	}
})
