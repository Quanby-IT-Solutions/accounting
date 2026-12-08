import type { Attributes } from "@opentelemetry/api"
import type { ExportResult } from "@opentelemetry/core"
import type { ReadableSpan, SpanExporter } from "@opentelemetry/sdk-trace-base"

import { isRedactedKey, REDACTED_VALUE, sanitizeLogUrl } from "@repo/observability"

/**
 * Risky flow F7: span attributes pass the same redaction rules as logs before
 * they leave the process. Attributes named after a redaction class
 * (`...authorization`, `...cookie`, `...password`, `...tin`, ...) are dropped;
 * path tokens (buyer links, reset links) in URL attributes and span names are
 * replaced with `[redacted]`; query strings are dropped from spans entirely,
 * because search text can be a TIN, an email or a buyer name; and any attribute
 * that would carry SQL bind values is dropped (`db.statement` keeps the
 * parameterised text only).
 */
const URL_ATTRIBUTES = [
	"url.full",
	"http.url",
	"http.target",
	"url.path",
	"http.route",
	"url",
] as const
const QUERY_ATTRIBUTES = new Set(["url.query", "http.query"])

/** The URL with path tokens redacted and any query string replaced by `?[redacted]`. */
function scrubUrl(url: string): string {
	const sanitized = sanitizeLogUrl(url) ?? url
	const queryStart = sanitized.indexOf("?")
	return queryStart === -1 ? sanitized : `${sanitized.slice(0, queryStart)}?${REDACTED_VALUE}`
}
const BIND_VALUE_ATTRIBUTE =
	/^db\.(statement\.parameters|query\.parameter\.|postgresql\.values|operation\.parameter)/i

function isDeniedAttribute(key: string): boolean {
	if (BIND_VALUE_ATTRIBUTE.test(key)) return true
	const lower = key.toLowerCase()
	const header = /\.header\.([^.]+)/.exec(lower)?.[1]
	const last = lower.slice(lower.lastIndexOf(".") + 1)
	return isRedactedKey(last) || (header !== undefined && isRedactedKey(header))
}

/** A copy of `attributes` that may leave the process. */
export function scrubSpanAttributes(attributes: Attributes): Attributes {
	const result: Attributes = {}
	for (const [key, value] of Object.entries(attributes)) {
		if (isDeniedAttribute(key)) continue
		result[key] = QUERY_ATTRIBUTES.has(key) ? REDACTED_VALUE : value
	}
	for (const key of URL_ATTRIBUTES) {
		const value = result[key]
		if (typeof value === "string") result[key] = scrubUrl(value)
	}
	return result
}

const URL_WITH_QUERY = /[^\s"'<>]*\?[^\s"'<>]+/g

function scrubEventAttributes(attributes: Attributes | undefined): Attributes | undefined {
	if (!attributes) return attributes
	const result = scrubSpanAttributes(attributes)
	for (const key of ["exception.message", "exception.stacktrace"]) {
		const value = result[key]
		if (typeof value === "string")
			result[key] = value.replace(URL_WITH_QUERY, match => sanitizeLogUrl(match) ?? match)
	}
	return result
}

function scrubbedCopy(span: ReadableSpan): ReadableSpan {
	const copy = Object.create(Object.getPrototypeOf(span) as object) as ReadableSpan
	return Object.assign(copy, span, {
		// HTTP span names can carry the raw path (`GET /api/v1/einvoice/buyer/<token>`).
		name: scrubUrl(span.name),
		attributes: scrubSpanAttributes(span.attributes),
		events: span.events?.map(event => ({
			...event,
			attributes: scrubEventAttributes(event.attributes),
		})),
		links: span.links?.map(link => ({
			...link,
			attributes: link.attributes && scrubSpanAttributes(link.attributes),
		})),
	})
}

/** Wraps the OTLP span exporter so every exported span is scrubbed first. */
export class ScrubbingSpanExporter implements SpanExporter {
	constructor(private readonly inner: SpanExporter) {}

	export(spans: ReadableSpan[], resultCallback: (result: ExportResult) => void): void {
		this.inner.export(spans.map(scrubbedCopy), resultCallback)
	}

	shutdown(): Promise<void> {
		return this.inner.shutdown()
	}

	forceFlush(): Promise<void> {
		return this.inner.forceFlush?.() ?? Promise.resolve()
	}
}
