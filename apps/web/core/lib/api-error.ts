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

const GENERIC_MESSAGES =
	/^(?:unknown error|internal server error|request failed|input validation failed|validation failed)\.?$/i

function validationMessages(value: unknown): string | undefined {
	if (!Array.isArray(value)) return undefined
	const messages = value.flatMap(issue => {
		const record = asRecord(issue)
		const message = messageText(record?.message)
		if (!message) return []
		const path = Array.isArray(record?.path)
			? record.path.filter(part => typeof part === "string" || typeof part === "number").join(".")
			: ""
		return [path ? `${path}: ${message}` : message]
	})
	return messages.length ? [...new Set(messages)].join("\n") : undefined
}

/** Read explicit API messages without rendering a raw response body or request metadata. */
export function getApiErrorMessage(error: unknown, fallback = "Request failed."): string {
	const record = asRecord(error)
	if (!record) return fallback
	const data = asRecord(record.data)
	// Older OpenAPI clients wrap a Nest error response in data.body and replace
	// its message with a generic HTTP error. Prefer the actual server reason.
	const candidates = [asRecord(data?.body), record, data]
	for (const candidate of candidates) {
		if (!candidate) continue
		const nested = asRecord(candidate.error)
		for (const message of [
			messageText(nested?.message),
			messageText(candidate.message),
			messageText(candidate.error),
		])
			if (message && !GENERIC_MESSAGES.test(message.trim())) return message
	}
	for (const candidate of candidates) {
		if (!candidate) continue
		const nested = asRecord(candidate.error)
		const details = asRecord(candidate.details) ?? asRecord(nested?.details)
		const message =
			validationMessages(candidate.issues) ??
			validationMessages(nested?.issues) ??
			validationMessages(details?.issues)
		if (message) return message
	}
	const statusText = messageText(record.statusText)
	return statusText && !GENERIC_MESSAGES.test(statusText.trim()) ? statusText : fallback
}

const PRIVATE_DETAIL_KEYS =
	/^(?:headers?|body|request|response|url|uri|cookie|set-cookie|authorization|password|token|secret|stack|cause|sql|query|params|input)$/i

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
