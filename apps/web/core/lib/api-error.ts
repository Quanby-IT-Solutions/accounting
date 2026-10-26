type ErrorRecord = Record<string, unknown>

function asRecord(value: unknown): ErrorRecord | null {
	return typeof value === "object" && value !== null ? (value as ErrorRecord) : null
}

function messageText(value: unknown): string | undefined {
	if (typeof value === "string" && value.trim()) return value
	if (Array.isArray(value)) {
		const messages = value.filter(
			(item): item is string => typeof item === "string" && !!item.trim()
		)
		if (messages.length) return messages.join("\n")
	}
	return undefined
}

/** Read explicit API messages without rendering a raw response body or request metadata. */
export function getApiErrorMessage(error: unknown, fallback = "Request failed."): string {
	const record = asRecord(error)
	if (!record) return fallback
	const data = asRecord(record.data)
	// Older OpenAPI clients wrap a Nest error response in data.body and replace
	// its message with a generic HTTP error. Prefer the actual server reason.
	for (const candidate of [asRecord(data?.body), record, data]) {
		if (!candidate) continue
		const nested = asRecord(candidate.error)
		const message =
			messageText(nested?.message) ?? messageText(candidate.message) ?? messageText(candidate.error)
		if (message) return message
	}
	return messageText(record.statusText) ?? fallback
}

const PRIVATE_DETAIL_KEYS =
	/^(?:headers?|body|request|response|url|uri|cookie|set-cookie|authorization|password|token|secret)$/i

/** Retain structured validation details, never transport credentials or raw bodies. */
export function safeApiErrorDetails(value: unknown, depth = 0): unknown {
	if (depth > 8) return undefined
	if (
		value === null ||
		typeof value === "string" ||
		typeof value === "number" ||
		typeof value === "boolean"
	)
		return value
	if (Array.isArray(value)) return value.map(item => safeApiErrorDetails(item, depth + 1))
	const record = asRecord(value)
	if (!record) return undefined
	return Object.fromEntries(
		Object.entries(record)
			.filter(([key]) => !PRIVATE_DETAIL_KEYS.test(key))
			.map(([key, item]) => [key, safeApiErrorDetails(item, depth + 1)])
	)
}
