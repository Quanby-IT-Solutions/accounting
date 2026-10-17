"use client"

import { useRouter } from "next/navigation"
import { queryOptions, useMutation, useQueryClient } from "@tanstack/react-query"
import { toast } from "sonner"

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

/**
 * Query hook for fetching the current user session.
 *
 * Session is cached for 5 minutes before becoming stale.
 * Uses Better Auth client which automatically handles cookies.
 */
export const sessionOptions = queryOptions({
	queryKey: sessionKeys.all,
	queryFn: async () => {
		const result = await authClient.getSession()
		if (result.error) {
			return null
		}
		return result.data
	},
	staleTime: 60 * 1000,
	retry: false,
})

/**
 * Mutation hook for signing out the current user.
 *
 * Invalidates the session query and redirects to home page on success.
 */
export function useSignOutMutation() {
	const router = useRouter()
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
				toast.error(
					"Signed out, but saved offline data could not be cleared. Clear this site's browser data on shared devices."
				)
			} finally {
				queryClient.clear()
			}
			router.push("/login")
			router.refresh()
		},
	})
}
