import { cache } from "react"

import type { AuthSession } from "@repo/auth"

import { getClientAddressHeaders, getCookieHeader } from "@/core/lib/cookie-utils"

import { getAuthUrl } from "./lib/utils"

// The database pool allows up to 10 seconds to establish a cold connection.
const SESSION_LOOKUP_TIMEOUT_MS = 15_000

export class SessionVerificationError extends Error {
	constructor(
		readonly retryable = true,
		readonly status?: number,
		readonly retryAfterMs = 1_000,
		readonly reason: "http" | "network" | "invalid_response" = "network"
	) {
		super("Your session could not be verified. Please try again.")
		this.name = "SessionVerificationError"
	}
}

function retryDelay(response: Response) {
	const value = response.headers.get("retry-after") ?? response.headers.get("x-retry-after")
	if (!value) return 1_000
	const seconds = Number(value)
	const delay = Number.isFinite(seconds) ? seconds * 1_000 : Date.parse(value) - Date.now()
	return Number.isFinite(delay) ? Math.min(60_000, Math.max(1_000, delay)) : 1_000
}

function isSession(value: unknown): value is AuthSession {
	if (!value || typeof value !== "object") return false
	const candidate = value as { user?: { id?: unknown }; session?: { id?: unknown } }
	return (
		typeof candidate.user?.id === "string" &&
		candidate.user.id.length > 0 &&
		typeof candidate.session?.id === "string" &&
		candidate.session.id.length > 0
	)
}

/**
 * Get current user session from backend.
 *
 * Server reads cannot return renewed cookies to the browser, so renewal is left
 * to the browser's same-origin auth requests. Only a confirmed missing or invalid
 * session is unauthenticated; service failures must not redirect users to login.
 *
 * @returns Promise<AuthSession | null> - The session data or null
 */
export const getSession = cache(async (): Promise<AuthSession | null> => {
	const cookieHeader = await getCookieHeader()
	if (!cookieHeader) return null

	for (let attempt = 0; attempt < 2; attempt++) {
		try {
			const response = await fetch(
				`${getAuthUrl()}/get-session?disableRefresh=true&disableCookieCache=true`,
				{
					headers: {
						"Content-Type": "application/json",
						"cookie": cookieHeader,
						// AUTH-2: off by default, so the headers are exactly as before.
						// eslint-disable-next-line no-restricted-properties -- AUTH-2 opt-in flag, read raw so env.ts validation is not added here (default unchanged)
						...(process.env.FORWARD_CLIENT_ADDRESS === "true"
							? await getClientAddressHeaders()
							: {}),
					},
					cache: "no-store",
					redirect: "manual",
					signal: AbortSignal.timeout(SESSION_LOOKUP_TIMEOUT_MS),
				}
			)

			if (response.status === 401 || response.status === 403) return null
			if (!response.ok) {
				throw new SessionVerificationError(
					response.status >= 500 || response.status === 408,
					response.status,
					retryDelay(response),
					"http"
				)
			}

			let session: unknown
			try {
				session = await response.json()
			} catch {
				throw new SessionVerificationError(true, response.status, 1_000, "invalid_response")
			}
			if (session === null) return null
			if (!isSession(session))
				throw new SessionVerificationError(true, response.status, 1_000, "invalid_response")
			return session
		} catch (error) {
			const failure =
				error instanceof SessionVerificationError ? error : new SessionVerificationError()
			if (attempt === 0 && failure.retryable) continue
			// Record only safe diagnostics; response bodies, cookies and credentials stay private.
			console.warn("[auth/session] Session lookup unavailable.", {
				reason: failure.reason,
				status: failure.status ?? null,
				attempts: attempt + 1,
			})
			throw failure
		}
	}
	throw new SessionVerificationError(false)
})
