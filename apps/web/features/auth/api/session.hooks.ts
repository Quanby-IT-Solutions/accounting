"use client"

import { queryOptions, useMutation, useQueryClient } from "@tanstack/react-query"

import { authClient } from "@/services/better-auth/auth-client"
import {
	clearOfflineDataAfterSignOut,
	confirmOfflineSignOut,
} from "@/features/offline/components/offline-provider"

/**
 * Centralized query keys for session-related queries.
 * Use these constants to ensure consistent cache invalidation.
 */
export const sessionKeys = {
	all: ["session"] as const,
}

class SessionQueryError extends Error {
	constructor(readonly retryable: boolean) {
		super("Your session could not be verified. Please try again.")
	}
}

/**
 * Query hook for fetching the current user session.
 *
 * Session is cached for 1 minute before becoming stale.
 * Uses Better Auth client which automatically handles cookies.
 */
export const sessionOptions = queryOptions({
	queryKey: sessionKeys.all,
	queryFn: async () => {
		const result = await authClient.getSession()
		if (result.error) {
			const status = result.error.status
			if (status === 401 || status === 403) return null
			throw new SessionQueryError(
				typeof status !== "number" || status >= 500 || status === 408 || status === 429
			)
		}
		if (result.data === null) return null
		if (!result.data?.user?.id || !result.data?.session?.id) throw new SessionQueryError(true)
		return result.data
	},
	staleTime: 60 * 1000,
	retry: (failureCount, error) =>
		failureCount < 1 && (!(error instanceof SessionQueryError) || error.retryable),
	retryDelay: 300,
})

const SIGN_OUT_NOTICE_KEY = "qei:sign-out-notice"

/**
 * Sign-out ends with a full page load, so a warning raised on the way out is
 * carried to the sign-in page in sessionStorage (this tab only) and shown
 * there once.
 */
function rememberSignOutNotice(message: string) {
	try {
		sessionStorage.setItem(SIGN_OUT_NOTICE_KEY, message)
	} catch {
		// Storage unavailable: the warning cannot outlive the page load.
	}
}

/** The warning left by the last sign-out in this tab, removed once read. */
export function takeSignOutNotice(): string | null {
	try {
		const message = sessionStorage.getItem(SIGN_OUT_NOTICE_KEY)
		sessionStorage.removeItem(SIGN_OUT_NOTICE_KEY)
		return message
	} catch {
		return null
	}
}

/**
 * Mutation hook for signing out the current user.
 *
 * Clears this user's queries and offline data, then loads /login as a new page.
 */
export function useSignOutMutation() {
	const queryClient = useQueryClient()

	return useMutation({
		mutationKey: ["auth", "signOut"],
		meta: {
			toast: {
				loading: "Signing out...",
				success: "Signed out successfully.",
			},
		},
		mutationFn: async () => {
			if (!(await confirmOfflineSignOut())) {
				throw new Error("Sign out canceled. Your offline drafts are still saved on this device.")
			}
			const result = await authClient.signOut()
			if (result.error) {
				throw new Error(result.error.message || "Failed to sign out")
			}
			return result
		},
		onSuccess: async () => {
			try {
				await clearOfflineDataAfterSignOut()
			} catch {
				// Shown on the sign-in page after the reload (P03, P12).
				rememberSignOutNotice(
					"Signed out, but saved offline data could not be cleared. Clear this site's browser data on shared devices."
				)
			} finally {
				await queryClient.cancelQueries()
				queryClient.clear()
			}
			// A full page load, like sign-in. A soft navigation kept the signed-out
			// user's page alive behind /login: its mounted queries and workspace
			// fetch guards fired again, with that user's workspace headers, as soon
			// as the next user's session existed (P03).
			window.location.replace("/login")
		},
	})
}
