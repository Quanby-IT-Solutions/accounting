import { maskAuditValues, type AuditValues } from "@repo/db/audit-log"

export { maskAuditValues }

export const PROTECTED_KEY =
	/(?:password|passcode|token|secret|api[_-]?key|authorization|cookie|session|bank(?:[_\s-]?(?:account|number))?|account[_\s-]?number|iban|routing|card(?:[_\s-]?number)?|cvv|pin|e-?mail|phone|mobile|\btin\b|tax[_-]?id|address|osca|signature|beneficiary|cardholder)/i
export const PREFERRED_REFERENCE_KEYS = [
	"referenceNo",
	"invoiceNo",
	"documentNo",
	"receiptNo",
	"sourceReference",
]
export const REFERENCE_KEY =
	/(?:invoice|receipt|document|reference|report|reading|journal|export|adjustment)(?:[_\s-]?(?:no|number|reference|id))?/i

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

function referenceText(value: unknown) {
	if ((typeof value === "string" && value.trim()) || typeof value === "number") return String(value)
	return null
}

export function findAuditReference(...values: AuditValues[]) {
	for (const valuesObject of values) {
		if (!valuesObject) continue
		for (const key of PREFERRED_REFERENCE_KEYS) {
			const reference = referenceText(valuesObject[key])
			if (reference) return reference
		}
	}
	for (const valuesObject of values) {
		if (!valuesObject) continue
		for (const [key, value] of Object.entries(valuesObject)) {
			if (!REFERENCE_KEY.test(key) || PROTECTED_KEY.test(key)) continue
			const reference = referenceText(value)
			if (reference) return reference
		}
	}
	return null
}

export const auditTrailExportHeader = [
	"Date/time (Asia/Manila)",
	"User name",
	"User ID",
	"Role",
	"Module",
	"Entity type",
	"Entity ID",
	"Source/reference",
	"Action",
	"Activity",
	"IP address",
	"Before values (masked)",
	"After values (masked)",
] as const

export function auditTrailExportRow(event: {
	createdAt: string
	userName: string | null
	userId: string | null
	userRole: string | null
	module: string
	entityName: string
	entityId: string | null
	reference: string | null
	action: string
	activity: string
	ipAddress: string | null
	oldValues: Record<string, unknown> | null
	newValues: Record<string, unknown> | null
}) {
	return [
		new Intl.DateTimeFormat("en-PH", {
			dateStyle: "medium",
			timeStyle: "medium",
			timeZone: "Asia/Manila",
		}).format(new Date(event.createdAt)),
		event.userName ?? "System",
		event.userId ?? "",
		event.userRole ?? "",
		event.module,
		event.entityName,
		event.entityId ?? "",
		event.reference ?? "",
		event.action,
		event.activity,
		event.ipAddress ?? "",
		event.oldValues ? JSON.stringify(event.oldValues) : "",
		event.newValues ? JSON.stringify(event.newValues) : "",
	]
}

export function escapeCsvCell(value: unknown) {
	const text = value === null || value === undefined ? "" : String(value)
	return /[",\r\n]/.test(text) ? `"${text.replaceAll('"', '""')}"` : text
}
