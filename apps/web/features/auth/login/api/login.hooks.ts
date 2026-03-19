"use client"

import type { Route } from "next"
import { useRouter } from "next/navigation"
import { useMutation, useQueryClient } from "@tanstack/react-query"

import { authClient } from "@/services/better-auth/auth-client"
import { orpc } from "@/services/orpc/client"
import { sessionKeys } from "@/features/auth/api/session.hooks"

import type { Login } from "./login.schema"

function asRecord(value: unknown): Record<string, unknown> | null {
	return typeof value === "object" && value !== null ? (value as Record<string, unknown>) : null
}

function asString(value: unknown): string | null {
	return typeof value === "string" && value.trim().length > 0 ? value : null
}

function mapAuthCodeToMessage(code: string): string | null {
	if (code === "INVALID_EMAIL_OR_PASSWORD") return "Invalid email or password"
	if (code === "INVALID_EMAIL") return "Not a valid email"
	if (code === "EMAIL_NOT_VERIFIED") return "Email is not verified"
	if (code === "INTERNAL_SERVER_ERROR") return "Internal server error. Please try again."
	return null
}

function getAuthErrorMessage(error: unknown, fallback: string): string {
	const record = asRecord(error)
	if (!record) {
		if (error instanceof Error && asString(error.message)) {
			return error.message
		}
		return fallback
	}

	const code = asString(record.code)
	if (code) {
		const mapped = mapAuthCodeToMessage(code)
		if (mapped) return mapped
	}

	const directMessage = asString(record.message)
	if (directMessage) return directMessage

	const nestedError = asRecord(record.error)
	if (nestedError) {
		const nestedCode = asString(nestedError.code)
		if (nestedCode) {
			const mapped = mapAuthCodeToMessage(nestedCode)
			if (mapped) return mapped
		}

		const nestedMessage = asString(nestedError.message)
		if (nestedMessage) return nestedMessage
	}

	const statusText = asString(record.statusText)
	if (statusText) return statusText

	const status = typeof record.status === "number" ? record.status : null
	if (status === 401) return "Invalid email or password"
	if (status === 400) return "Please check your input and try again"
	if (status === 500) return "Internal server error. Please try again."

	return fallback
}

export function useLoginMutation() {
	const router = useRouter()
	const queryClient = useQueryClient()

	return useMutation({
		mutationKey: ["auth", "signIn"],
		meta: {
			toast: {
				loading: "Signing in...",
				success: "Signed in successfully.",
			},
		},
		mutationFn: async (data: Login) => {
			const result = await authClient.signIn.email(data)
			if (result.error) {
				const message = getAuthErrorMessage(result.error, "Failed to sign in")
				const errorData = asRecord(result.error)
				console.error("Login error:", {
					code: asString(errorData?.code),
					message: asString(errorData?.message),
					status: errorData?.status,
					statusText: asString(errorData?.statusText),
					raw: result.error,
				})
				throw new Error(message)
			}
			return result
		},
		onSuccess: async (result) => {
			const rawResult = asRecord((result as any)?.data)
			if (rawResult?.twoFactorRedirect === true) {
				return
			}

			queryClient.invalidateQueries({ queryKey: sessionKeys.all })
			
			// Role-based redirect
			const userRole = (result.data?.user as any)?.role

			if (userRole === "enduser") {
				router.push("/enduser/ppmp" as Route)
			} else if (userRole === "supply") {
				router.push("/supply/purchase-order" as Route)
			} else if (userRole === "inspection") {
				router.push("/inspection/purchase-order" as Route)
			} else if (userRole === "superadmin") {
				router.push("/superadmin/dashboard" as Route)
			} else {
				router.push("/dashboard" as Route) // Default fallback
			}

			router.refresh()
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
