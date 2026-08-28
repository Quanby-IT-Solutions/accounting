type AuditValues = Record<string, unknown> | null

const PROTECTED_KEY =
	/(?:password|passcode|token|secret|api[_-]?key|authorization|cookie|session|bank(?:[_\s-]?(?:account|number))?|account[_\s-]?number|iban|routing|card(?:[_\s-]?number)?|cvv|pin)/i
const REFERENCE_KEY =
	/(?:invoice|receipt|document|reference|report|reading|journal|export|adjustment)(?:[_\s-]?(?:no|number|reference|id))?/i
const MASKED = "••••••"

function safelyCopy(value: unknown, key = ""): unknown {
	if (PROTECTED_KEY.test(key)) return MASKED
	if (Array.isArray(value)) return value.map(item => safelyCopy(item))
	if (value && typeof value === "object") {
		return Object.fromEntries(
			Object.entries(value as Record<string, unknown>).map(([childKey, childValue]) => [
				childKey,
				safelyCopy(childValue, childKey),
			])
		)
	}
	return value
}

export function maskAuditValues(values: AuditValues): AuditValues {
	return values ? (safelyCopy(values) as Record<string, unknown>) : null
}

function displayValue(value: unknown) {
	if (value === null || value === undefined || value === "") return "—"
	if (typeof value === "string") return value
	if (typeof value === "number" || typeof value === "boolean") return String(value)
	return JSON.stringify(value)
}

export type AuditFieldDifference = {
	field: string
	before: string
	after: string
	changed: boolean
}

export function formatAuditDifferences(beforeValues: AuditValues, afterValues: AuditValues) {
	const before = maskAuditValues(beforeValues) ?? {}
	const after = maskAuditValues(afterValues) ?? {}
	const fields = new Set([...Object.keys(before), ...Object.keys(after)])
	return [...fields]
		.sort((left, right) => left.localeCompare(right))
		.map(field => {
			const previous = before[field]
			const next = after[field]
			const previousDisplay = displayValue(previous)
			const nextDisplay = displayValue(next)
			return {
				field,
				before: previousDisplay,
				after: nextDisplay,
				changed: previousDisplay !== nextDisplay,
			}
		})
}

export function findAuditReference(...values: AuditValues[]) {
	for (const valuesObject of values) {
		if (!valuesObject) continue
		for (const [key, value] of Object.entries(valuesObject)) {
			if (!REFERENCE_KEY.test(key) || PROTECTED_KEY.test(key)) continue
			if (typeof value === "string" || typeof value === "number") return String(value)
		}
	}
	return null
}

export function escapeCsvCell(value: unknown) {
	const text = value === null || value === undefined ? "" : String(value)
	return /[",\r\n]/.test(text) ? `"${text.replaceAll('"', '""')}"` : text
}
