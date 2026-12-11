import { redactPersonalText } from "./error-report-scrub.js"
import { redact, REDACTED_VALUE, sanitizeLogUrl } from "./redaction.js"

/**
 * OBS-5: analytics event properties that may leave the process. On top of the
 * log policy (every redaction-class key replaced), analytics also drops money
 * and document identity, which product analytics never needs: amounts, totals,
 * tax and invoice or receipt numbers. URL properties follow the log rule
 * (credential parameters and path tokens), and every string also loses
 * TIN-shaped numbers and email addresses. Returns a copy.
 */
const ANALYTICS_DENIED_KEY =
	/amount|total|subtotal|vat|tax|price|balance|discount|invoiceno|invoicenumber|receiptno|receiptnumber|documentno|documentnumber|seriesno|ornumber|sinumber/i
const URL_PROPERTY = /url|href|referr?er|pathname|location/i

function scrubValue(key: string, value: unknown): unknown {
	if (ANALYTICS_DENIED_KEY.test(key.replace(/[-_$\s]/g, ""))) return REDACTED_VALUE
	if (typeof value === "string")
		return redactPersonalText(URL_PROPERTY.test(key) ? (sanitizeLogUrl(value) ?? value) : value)
	if (Array.isArray(value)) return value.map(item => scrubValue("", item))
	if (value && typeof value === "object") {
		return Object.fromEntries(
			Object.entries(value as Record<string, unknown>).map(([k, v]) => [k, scrubValue(k, v)])
		)
	}
	return value
}

export function scrubEventProperties(properties: Record<string, unknown>): Record<string, unknown> {
	return scrubValue("", redact(properties)) as Record<string, unknown>
}
