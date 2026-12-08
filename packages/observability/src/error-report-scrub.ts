import {
	isRedactedKey,
	redact,
	REDACTED_VALUE,
	redactSqlParams,
	sanitizeLogUrl,
} from "./redaction.js"

/**
 * OBS-3, risky flow F7: what an error report may carry when it leaves the
 * process (Sentry `beforeSend` / `beforeBreadcrumb`, server and browser).
 * Typed structurally so this package doesn't depend on a Sentry SDK.
 */

/** A URL with path tokens redacted and any query string replaced by `?[redacted]`; search text can be a TIN. */
export function sanitizeExportUrl(url: string): string {
	const sanitized = sanitizeLogUrl(url) ?? url
	const queryStart = sanitized.indexOf("?")
	return queryStart === -1 ? sanitized : `${sanitized.slice(0, queryStart)}?${REDACTED_VALUE}`
}

const URL_IN_TEXT = /(?:https?:\/\/[^\s"'<>]+|\/[^\s"'<>]*\?[^\s"'<>]+)/g

/** A Philippine TIN as people write it: 123-456-789 or 123-456-789-000(00), dashes or spaces optional. */
const TIN_IN_TEXT = /\b\d{3}[- ]?\d{3}[- ]?\d{3}(?:[- ]?\d{3,5})?\b/g

const EMAIL_IN_TEXT = /[A-Za-z0-9._%+-]+(?:@|%40)[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g

/** Text with TIN-shaped numbers and email addresses replaced. */
export function redactPersonalText(text: string): string {
	return text.replace(TIN_IN_TEXT, REDACTED_VALUE).replace(EMAIL_IN_TEXT, REDACTED_VALUE)
}

/** Free text (an error message) with URLs sanitized, TIN-shaped numbers, emails and SQL bind values dropped. */
export function sanitizeExportText(text: string): string {
	return redactPersonalText(
		redactSqlParams(text).replace(URL_IN_TEXT, match => sanitizeExportUrl(match))
	)
}

/** Request headers an error report keeps; everything else (cookies, authorization, addresses) is dropped. */
const KEPT_HEADERS = new Set(["accept", "content-type", "user-agent", "x-request-id"])

interface ReportRequest {
	url?: string
	query_string?: unknown
	cookies?: unknown
	data?: unknown
	env?: unknown
	headers?: Record<string, string>
}

interface ReportBreadcrumb {
	category?: string
	message?: string
	data?: Record<string, unknown>
}

export interface ErrorReportLike {
	request?: ReportRequest
	user?: unknown
	extra?: Record<string, unknown>
	contexts?: Record<string, unknown>
	tags?: Record<string, unknown>
	message?: string
	transaction?: string
	breadcrumbs?: ReportBreadcrumb[]
	exception?: { values?: Array<{ value?: string }> }
}

/** A breadcrumb that may leave the process, or `null` to drop it. Console breadcrumbs are dropped. */
export function scrubErrorReportBreadcrumb<T extends ReportBreadcrumb>(breadcrumb: T): T | null {
	if (breadcrumb.category === "console") return null
	const copy = { ...breadcrumb }
	if (typeof copy.message === "string") copy.message = sanitizeExportText(copy.message)
	if (copy.data) {
		const data = redact(copy.data)
		for (const key of ["url", "from", "to"]) {
			const value = data[key]
			if (typeof value === "string") data[key] = sanitizeExportUrl(value)
		}
		copy.data = data
	}
	return copy
}

/**
 * An error report that may leave the process: no cookies, body, query string,
 * user or non-allowlisted headers; URLs without tokens or queries; messages
 * without SQL bind values; extra data and contexts redacted. Returns a copy.
 */
export function scrubErrorReport<T extends ErrorReportLike>(report: T): T {
	const copy: T = { ...report }
	delete copy.user
	if (copy.request) {
		const { url, headers } = copy.request
		copy.request = {
			...(url ? { url: sanitizeExportUrl(url) } : {}),
			...(headers
				? {
						headers: Object.fromEntries(
							Object.entries(headers).filter(
								([name]) => KEPT_HEADERS.has(name.toLowerCase()) && !isRedactedKey(name)
							)
						),
					}
				: {}),
		}
	}
	if (copy.extra) copy.extra = redact(copy.extra)
	if (copy.contexts) copy.contexts = redact(copy.contexts)
	if (copy.tags) copy.tags = redact(copy.tags)
	if (typeof copy.message === "string") copy.message = sanitizeExportText(copy.message)
	if (typeof copy.transaction === "string") copy.transaction = sanitizeExportUrl(copy.transaction)
	if (copy.exception?.values) {
		copy.exception = {
			...copy.exception,
			values: copy.exception.values.map(value =>
				typeof value.value === "string"
					? { ...value, value: sanitizeExportText(value.value) }
					: value
			),
		}
	}
	if (copy.breadcrumbs) {
		copy.breadcrumbs = copy.breadcrumbs
			.map(scrubErrorReportBreadcrumb)
			.filter((b): b is ReportBreadcrumb => b !== null)
	}
	return copy
}
