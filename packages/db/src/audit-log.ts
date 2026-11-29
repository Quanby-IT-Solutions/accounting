import { auditLogs } from "./schema.js"

export type AuditAction = (typeof auditLogs.action.enumValues)[number]

export type AuditValues = Record<string, unknown> | null

const PROTECTED_KEY =
	/(?:password|passcode|token|secret|api[_-]?key|authorization|cookie|session|bank(?:[_\s-]?(?:account|number))?|account[_\s-]?number|iban|routing|card(?:[_\s-]?number)?|cvv|pin|e-?mail|phone|mobile|\btin\b|tax[_-]?id|address|osca|signature|beneficiary|cardholder)/i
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

/** Mask secrets and personal data before an audit row is stored or shown. */
export function maskAuditValues(values: AuditValues): AuditValues {
	return values ? (safelyCopy(values) as Record<string, unknown>) : null
}

export type AuditEventInput = {
	companyId: string | null
	branchId?: number | null
	terminalId?: number | null
	userId?: string | null
	userName?: string | null
	actorRole?: string | null
	action: AuditAction
	module: string
	entityName: string
	entityId?: string | null
	activity: string
	oldValues?: AuditValues
	newValues?: AuditValues
	ipAddress?: string | null
	userAgent?: string | null
	reference?: string | null
	createdAt?: Date
}

export type AuditWriter = {
	insert: (table: typeof auditLogs) => {
		values: (values: typeof auditLogs.$inferInsert) => unknown
	}
}

function wholeId(value: number | null | undefined) {
	return typeof value === "number" && Number.isSafeInteger(value) && value > 0 ? value : null
}

function evidenceValues(values: AuditValues, extras: Record<string, unknown>) {
	const merged = { ...extras, ...(values ?? {}) }
	if (Object.keys(merged).length === 0) return null
	return maskAuditValues(merged)
}

/**
 * Insert one append-only audit row. Callers keep this inside the same
 * transaction as the business change so a failed audit rolls the change back.
 */
export async function recordAuditEvent(db: AuditWriter, input: AuditEventInput) {
	const reference = input.reference?.trim() || null
	const newValues = evidenceValues(input.newValues ?? null, {
		...(reference ? { referenceNo: reference } : {}),
		...(input.actorRole ? { actorRole: input.actorRole } : {}),
	})
	const oldValues = maskAuditValues(input.oldValues ?? null)
	const pending = db.insert(auditLogs).values({
		companyId: input.companyId,
		branchId: wholeId(input.branchId),
		terminalId: wholeId(input.terminalId),
		userId: input.userId ?? null,
		userName: input.userName ?? null,
		action: input.action,
		module: input.module,
		entityName: input.entityName,
		entityId: input.entityId ?? null,
		activity: input.activity,
		oldValues,
		newValues,
		ipAddress: input.ipAddress ?? null,
		userAgent: input.userAgent ?? null,
		createdAt: input.createdAt ?? new Date(),
	}) as {
		returning?: (shape: { id: typeof auditLogs.id }) => Promise<Array<{ id: number }>>
	} & Promise<unknown>
	if (typeof pending.returning === "function") {
		const [created] = await pending.returning({ id: auditLogs.id })
		return created?.id ?? null
	}
	await pending
	return null
}
