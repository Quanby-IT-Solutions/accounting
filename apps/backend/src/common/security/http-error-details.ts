import { HttpException } from "@nestjs/common"

const PRIVATE_DETAIL_KEYS =
	/(?:password|token|secret|credential|authorization|cookie|api[_-]?key|connection)|(?:url|uri)$|^(?:stack|cause|query|sql|params?|parameters?|detail|constraint|schema|table|column|headers?|body|request|response|input|output|debug|diagnostics?)$/i

/** Keep intended validation metadata while excluding transport and database diagnostics. */
function publicDetails(value: unknown, seen = new WeakSet<object>(), depth = 0): unknown {
	if (depth > 8) return undefined
	if (
		value === null ||
		typeof value === "string" ||
		typeof value === "number" ||
		typeof value === "boolean"
	)
		return value
	if (typeof value !== "object" || value === null || seen.has(value)) return undefined
	seen.add(value)
	const result = Array.isArray(value)
		? value.map(item => publicDetails(item, seen, depth + 1))
		: Object.fromEntries(
				Object.entries(value)
					.filter(([key]) => !PRIVATE_DETAIL_KEYS.test(key))
					.map(([key, item]) => [key, publicDetails(item, seen, depth + 1)])
			)
	seen.delete(value)
	return result
}

/** Preserve explicit business details without returning raw infrastructure error objects. */
export function publicHttpErrorDetails(error: unknown): Record<string, unknown> | undefined {
	if (!(error instanceof HttpException)) return undefined
	const body = error.getResponse()
	if (typeof body !== "object" || body === null) return undefined
	const record = body as Record<string, unknown>
	const details =
		error.getStatus() < 500
			? (publicDetails(
					Object.fromEntries(
						Object.entries(record).filter(
							([key]) => !["message", "statusCode", "error"].includes(key)
						)
					)
				) as Record<string, unknown>)
			: {
					// These deliberately public fields identify retryable document failures.
					...(typeof record.code === "string" && /^[A-Z][A-Z0-9_]{0,79}$/.test(record.code)
						? { code: record.code }
						: {}),
					...(typeof record.invoiceId === "number" &&
					Number.isSafeInteger(record.invoiceId) &&
					record.invoiceId > 0
						? { invoiceId: record.invoiceId }
						: {}),
				}
	return Object.keys(details).length > 0 ? details : undefined
}
