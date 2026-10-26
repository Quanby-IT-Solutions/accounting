import { ORPCError } from "@orpc/client"

import { getApiErrorMessage, safeApiErrorDetails } from "@/core/lib/api-error"

/** Adapt the Nest exception envelope; native oRPC errors keep their own decoder. */
export function decodeNestApiError(body: unknown, response: { status: number }) {
	if (!body || typeof body !== "object" || !("success" in body) || body.success !== false)
		return undefined
	const error = "error" in body ? body.error : undefined
	if (!error || typeof error !== "object") return undefined
	const code = "code" in error && typeof error.code === "string" ? error.code : "UNKNOWN_ERROR"
	const details = "details" in error ? safeApiErrorDetails(error.details) : undefined
	return new ORPCError(code, {
		status: response.status,
		message: getApiErrorMessage(body),
		...(details === undefined ? {} : { data: { details } }),
	})
}
