"use client"

import { useMutation, useQueryClient } from "@tanstack/react-query"

import { redirectQueryValue, safeReturnPath } from "@/core/lib/return-path"
import { authClient } from "@/services/better-auth/auth-client"
import { orpc } from "@/services/orpc/client"
import { getAuthErrorMessage } from "@/features/auth/api/auth-error"
import { sessionKeys } from "@/features/auth/api/session.hooks"

import type { Login } from "./login.schema"

function asRecord(value: unknown): Record<string, unknown> | null {
	return typeof value === "object" && value !== null ? (value as Record<string, unknown>) : null
}

function returnPathFromLocation() {
	const search = typeof window.location?.search === "string" ? window.location.search : ""
	return safeReturnPath(redirectQueryValue(search))
}

export function useLoginMutation() {
	const queryClient = useQueryClient()

	return useMutation({
		mutationKey: ["auth", "signIn"],
		retry: false,
		meta: {
			toast: {
				loading: "Signing in...",
				success: "Signed in successfully.",
			},
		},
		mutationFn: async (data: Login) => {
			const result = await authClient.signIn.email({
				...data,
				rememberMe: true,
				callbackURL: returnPathFromLocation(),
			})
			if (result.error) {
				const message = getAuthErrorMessage(result.error, "Failed to sign in")
				throw new Error(message)
			}
			return result
		},
		onSuccess: async result => {
			const rawResult = asRecord(result?.data)
			if (rawResult?.twoFactorRedirect === true) {
				return
			}

			queryClient.invalidateQueries({ queryKey: sessionKeys.all })

			window.location.assign(returnPathFromLocation())
		},
	})
}

export function useRequestForgotPasswordMutation() {
	return useMutation({
		...orpc.users.requestForgotPassword.mutationOptions(),
		meta: {
			toast: {
				silent: true,
			},
		},
	})
}

export function useCompleteForgotPasswordMutation() {
	return useMutation({
		...orpc.users.completeForgotPassword.mutationOptions(),
		meta: {
			toast: {
				silent: true,
			},
		},
	})
}
