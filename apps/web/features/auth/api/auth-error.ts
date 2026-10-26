import { getApiErrorMessage } from "@/core/lib/api-error"

export function getAuthErrorMessage(error: unknown, fallback: string): string {
	const record = error && typeof error === "object" ? (error as Record<string, unknown>) : {}
	const nested =
		record.error && typeof record.error === "object"
			? (record.error as Record<string, unknown>)
			: {}
	const code = nested.code ?? record.code
	if (code === "INVALID_EMAIL_OR_PASSWORD") return "Invalid username and/or password"
	if (code === "INVALID_EMAIL") return "Please enter a valid email address."
	if (code === "EMAIL_NOT_VERIFIED") return "Please verify your email address before signing in."
	const message = getApiErrorMessage(error, "")
	if (message) return message
	if (record.status === 429) return "Too many attempts. Please try again later."
	if (record.status === 401) return "Invalid username and/or password"
	if (record.status === 502 || record.status === 503)
		return "The authentication service is unavailable. Please try again."
	return fallback
}
