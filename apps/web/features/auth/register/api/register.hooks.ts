"use client"

import { useMutation, useQueryClient } from "@tanstack/react-query"

import { authClient } from "@/services/better-auth/auth-client"
import { getAuthErrorMessage } from "@/features/auth/api/auth-error"
import { sessionKeys } from "@/features/auth/api/session.hooks"

import type { Register } from "./register.schema"

export function useRegisterMutation() {
	const queryClient = useQueryClient()

	return useMutation({
		mutationKey: ["auth", "signUp"],
		retry: false,
		meta: {
			toast: {
				loading: "Creating account...",
				success: "Account created successfully.",
			},
		},
		mutationFn: async (data: Register) => {
			const response = await fetch("/api/v1/registration", {
				method: "POST",
				headers: { "Content-Type": "application/json" },
				body: JSON.stringify({
					name: data.name.trim(),
					email: data.email.trim().toLowerCase(),
					password: data.password,
				}),
			})
			const body = await response.json().catch(() => null)
			if (!response.ok)
				throw new Error(
					getAuthErrorMessage(
						body ?? { status: response.status },
						"Unable to create your account. Please try again."
					)
				)
			if (body?.verificationRequired === true) {
				return { verificationRequired: true, signedIn: false }
			}
			// Account creation has committed. A session failure must not invite duplicate registration.
			try {
				const result = await authClient.signIn.email({
					email: data.email.trim().toLowerCase(),
					password: data.password,
					rememberMe: true,
				})
				return { signedIn: !result.error && !!result.data }
			} catch {
				return { signedIn: false }
			}
		},
		onSuccess: result => {
			queryClient.invalidateQueries({ queryKey: sessionKeys.all })
			if ("verificationRequired" in result) {
				window.location.assign("/verify-email")
				return
			}
			window.location.assign(
				result.signedIn ? "/accounting/company-profile" : "/login?registered=1"
			)
		},
	})
}
