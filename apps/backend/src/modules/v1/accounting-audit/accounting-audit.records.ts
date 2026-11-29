import { maskAuditValues } from "./accounting-audit-format"
import { accountingSourceHref } from "./accounting-audit.rules"

export type AuditOrigin = "audit_log" | "record"

export type ListedAuditEvent = {
	id: number
	companyId: string | null
	branchId: number | null
	userId: string | null
	userName: string | null
	userRole: string | null
	action: string
	module: string
	entityName: string
	entityId: string | null
	activity: string
	oldValues: Record<string, unknown> | null
	newValues: Record<string, unknown> | null
	ipAddress: string | null
	userAgent: string | null
	terminalId: number | null
	reference: string | null
	createdAt: string
	sourceHref: string | null
	origin: AuditOrigin
}

const POSTED_INVOICE = new Set(["posted", "paid", "partially_paid", "voided", "refunded"])

export function auditCoverageKey(
	event: Pick<ListedAuditEvent, "module" | "entityName" | "entityId" | "action">
) {
	return `${event.module}|${event.entityName}|${event.entityId ?? ""}|${event.action}`
}

/** Stable id outside the audit_logs serial range so a source row never collides with a stored event. */
export function derivedEventId(key: string) {
	let hash = 2_166_136_261
	for (let index = 0; index < key.length; index++) {
		hash ^= key.charCodeAt(index)
		hash = Math.imul(hash, 1_677_761_9)
	}
	return 1_000_000_000 + ((hash >>> 0) % 900_000_000)
}

function occurred(value: Date | string | null | undefined) {
	if (!value) return null
	const date = value instanceof Date ? value : new Date(value)
	if (Number.isNaN(date.getTime()) || date.getTime() <= 0) return null
	return date
}

function documentNo(invoiceNo: string | null | undefined, receiptNo: string | null | undefined) {
	const invoice = invoiceNo?.trim()
	if (invoice) return invoice
	const receipt = receiptNo?.trim()
	return receipt || null
}

function recordEvent(
	input: Omit<
		ListedAuditEvent,
		| "id"
		| "oldValues"
		| "ipAddress"
		| "userAgent"
		| "sourceHref"
		| "origin"
		| "createdAt"
		| "newValues"
	> & {
		createdAt: Date
		newValues: Record<string, unknown>
	}
): ListedAuditEvent {
	const key = auditCoverageKey(input)
	return {
		...input,
		id: derivedEventId(key),
		oldValues: null,
		newValues: maskAuditValues(input.newValues),
		ipAddress: null,
		userAgent: null,
		sourceHref: accountingSourceHref(input.module, input.entityId),
		origin: "record",
		createdAt: input.createdAt.toISOString(),
	}
}

export type InvoiceRecordRow = {
	id: number
	companyId: string
	branchId: number | null
	terminalId: number | null
	cashierId: string | null
	userName: string | null
	userRole: string | null
	invoiceNo: string | null
	receiptNo: string | null
	status: string
	netAmount: string
	balanceDue: string
	outputVatAmount: string
	createdAt: Date
	postedAt: Date | null
}

export function salesInvoiceRecordEvents(row: InvoiceRecordRow): ListedAuditEvent[] {
	const reference = documentNo(row.invoiceNo, row.receiptNo)
	const createdAt = occurred(row.createdAt)
	if (!createdAt) return []
	const values = {
		referenceNo: reference,
		invoiceNo: row.invoiceNo,
		receiptNo: row.receiptNo,
		status: row.status,
		netAmount: row.netAmount,
		balanceDue: row.balanceDue,
		outputVatAmount: row.outputVatAmount,
	}
	const shared = {
		companyId: row.companyId,
		branchId: row.branchId,
		terminalId: row.terminalId,
		userId: row.cashierId,
		userName: row.userName,
		userRole: row.userRole,
		module: "sales-invoice",
		entityName: "sales_invoice",
		entityId: String(row.id),
		reference,
	}
	const events = [
		recordEvent({
			...shared,
			action: "create",
			activity: `Created sales invoice ${reference ?? row.id}`,
			createdAt,
			newValues: values,
		}),
	]
	const postedAt = occurred(row.postedAt)
	if (postedAt && POSTED_INVOICE.has(row.status)) {
		events.push(
			recordEvent({
				...shared,
				action: "post",
				activity: `Posted sales invoice ${reference ?? row.id}`,
				createdAt: postedAt,
				newValues: { ...values, status: row.status },
			})
		)
	}
	return events
}

export type PaymentRecordRow = {
	id: number
	companyId: string
	branchId: number | null
	terminalId: number | null
	receivedById: string | null
	userName: string | null
	userRole: string | null
	amount: string
	paymentMethod: string
	referenceNo: string | null
	invoiceNo: string | null
	receiptNo: string | null
	receivedAt: Date
}

export function paymentRecordEvents(row: PaymentRecordRow): ListedAuditEvent[] {
	const receivedAt = occurred(row.receivedAt)
	if (!receivedAt) return []
	const reference = documentNo(row.invoiceNo, row.receiptNo) ?? row.referenceNo
	return [
		recordEvent({
			companyId: row.companyId,
			branchId: row.branchId,
			terminalId: row.terminalId,
			userId: row.receivedById,
			userName: row.userName,
			userRole: row.userRole,
			action: "create",
			module: "payments",
			entityName: "sales_payment",
			entityId: String(row.id),
			activity: `Recorded payment ${row.amount} for ${reference ?? `invoice ${row.id}`}`,
			reference,
			createdAt: receivedAt,
			newValues: {
				referenceNo: reference,
				amount: row.amount,
				paymentMethod: row.paymentMethod,
				paymentReference: row.referenceNo,
			},
		}),
	]
}

export type AdjustmentRecordRow = {
	id: number
	companyId: string
	branchId: number | null
	terminalId: number | null
	userId: string | null
	userName: string | null
	userRole: string | null
	invoiceNo: string | null
	receiptNo: string | null
	documentNo: string
	amount: string | null
	createdAt: Date
	postedAt: Date | null
}

function adjustmentEvents(
	row: AdjustmentRecordRow,
	kind: {
		module: string
		entityName: string
		postedAction: "void" | "refund" | "return"
		verb: string
	}
): ListedAuditEvent[] {
	const reference = documentNo(row.invoiceNo, row.receiptNo) ?? row.documentNo
	const shared = {
		companyId: row.companyId,
		branchId: row.branchId,
		terminalId: row.terminalId,
		userId: row.userId,
		userName: row.userName,
		userRole: row.userRole,
		module: kind.module,
		entityName: kind.entityName,
		entityId: String(row.id),
		reference,
	}
	const values = {
		referenceNo: reference,
		documentNo: row.documentNo,
		amount: row.amount,
	}
	const events: ListedAuditEvent[] = []
	const createdAt = occurred(row.createdAt)
	if (createdAt) {
		events.push(
			recordEvent({
				...shared,
				action: "create",
				activity: `Created ${kind.verb} ${row.documentNo} for ${reference ?? "a sales invoice"}`,
				createdAt,
				newValues: values,
			})
		)
	}
	const postedAt = occurred(row.postedAt)
	if (postedAt) {
		events.push(
			recordEvent({
				...shared,
				action: kind.postedAction,
				activity: `Posted ${kind.verb} ${row.documentNo} for ${reference ?? "a sales invoice"}`,
				createdAt: postedAt,
				newValues: values,
			})
		)
	}
	return events
}

export function voidRecordEvents(row: AdjustmentRecordRow) {
	return adjustmentEvents(row, {
		module: "void-transactions",
		entityName: "void_transaction",
		postedAction: "void",
		verb: "void",
	})
}

export function refundRecordEvents(row: AdjustmentRecordRow) {
	return adjustmentEvents(row, {
		module: "refund-transactions",
		entityName: "refund_transaction",
		postedAction: "refund",
		verb: "refund",
	})
}

export function returnRecordEvents(row: AdjustmentRecordRow) {
	return adjustmentEvents(row, {
		module: "sales-returns",
		entityName: "sales_return",
		postedAction: "return",
		verb: "return",
	})
}

export type JournalRecordRow = {
	id: number
	companyId: string | null
	branchId: number | null
	terminalId: number | null
	referenceNo: string
	description: string
	status: string
	createdAt: Date
	postedAt: Date | null
	createdById: string | null
	postedById: string | null
	createdByName: string | null
	postedByName: string | null
	createdByRole: string | null
	postedByRole: string | null
}

export function journalRecordEvents(row: JournalRecordRow): ListedAuditEvent[] {
	if (!row.companyId) return []
	const postedAt = occurred(row.postedAt)
	if (!postedAt || row.status.toLowerCase() !== "posted") return []
	return [
		recordEvent({
			companyId: row.companyId,
			branchId: row.branchId,
			terminalId: row.terminalId,
			userId: row.postedById ?? row.createdById,
			userName: row.postedByName ?? row.createdByName,
			userRole: row.postedByRole ?? row.createdByRole,
			action: "post",
			module: "general-ledger",
			entityName: "gl_journal_entries",
			entityId: String(row.id),
			activity: `Posted journal entry ${row.referenceNo}`,
			reference: row.referenceNo,
			createdAt: postedAt,
			newValues: {
				referenceNo: row.referenceNo,
				description: row.description,
				status: row.status,
			},
		}),
	]
}

function positiveInt(value: unknown) {
	if (typeof value === "bigint") return positiveInt(Number(value))
	const number =
		typeof value === "number"
			? value
			: typeof value === "string" && /^-?\d+$/.test(value.trim())
				? Number(value.trim())
				: Number.NaN
	if (!Number.isSafeInteger(number) || number <= 0) return null
	return number
}

function text(value: unknown) {
	if (typeof value === "string") return value
	if (typeof value === "number" || typeof value === "boolean" || typeof value === "bigint")
		return String(value)
	return null
}

function plainRecord(value: unknown): Record<string, unknown> | null {
	if (!value || typeof value !== "object" || Array.isArray(value) || value instanceof Date)
		return null
	const record: Record<string, unknown> = {}
	for (const [key, item] of Object.entries(value as Record<string, unknown>)) {
		if (item === undefined) continue
		if (typeof item === "bigint") {
			record[key] = item.toString()
			continue
		}
		if (item instanceof Date) {
			record[key] = Number.isNaN(item.getTime()) ? null : item.toISOString()
			continue
		}
		if (Array.isArray(item)) {
			record[key] = item.map(entry =>
				entry instanceof Date
					? entry.toISOString()
					: typeof entry === "bigint"
						? entry.toString()
						: entry
			)
			continue
		}
		if (item && typeof item === "object") {
			record[key] = plainRecord(item)
			continue
		}
		record[key] = item
	}
	return record
}

function isoTime(value: unknown) {
	if (value instanceof Date) return Number.isNaN(value.getTime()) ? null : value.toISOString()
	if (typeof value === "string" && value.trim()) {
		const date = new Date(value)
		return Number.isNaN(date.getTime()) ? null : date.toISOString()
	}
	return null
}

/** Make one list row match the public audit schema. Returns null when it cannot. */
export function publishAuditEvent(value: unknown): ListedAuditEvent | null {
	if (!value || typeof value !== "object") return null
	const row = value as Record<string, unknown>
	const id = positiveInt(row.id)
	const createdAt = isoTime(row.createdAt)
	const action = text(row.action)?.trim() ?? ""
	const moduleName = text(row.module)?.trim() ?? ""
	const entityName = text(row.entityName)?.trim() ?? ""
	const activity = text(row.activity)?.trim() ?? ""
	const origin = row.origin === "record" || row.origin === "audit_log" ? row.origin : null
	if (!id || !createdAt || !action || !moduleName || !entityName || !activity || !origin)
		return null
	return {
		id,
		companyId: text(row.companyId),
		branchId: positiveInt(row.branchId),
		userId: text(row.userId),
		userName: text(row.userName),
		userRole: text(row.userRole),
		action,
		module: moduleName,
		entityName,
		entityId: text(row.entityId),
		activity,
		oldValues: plainRecord(row.oldValues),
		newValues: plainRecord(row.newValues),
		ipAddress: text(row.ipAddress),
		userAgent: text(row.userAgent),
		terminalId: positiveInt(row.terminalId),
		reference: text(row.reference),
		createdAt,
		sourceHref: text(row.sourceHref),
		origin,
	}
}

export function publishAuditEvents(events: unknown[]) {
	const published: ListedAuditEvent[] = []
	for (const event of events) {
		const row = publishAuditEvent(event)
		if (!row) {
			const record = event && typeof event === "object" ? (event as Record<string, unknown>) : null
			const label = [record?.module, record?.action, record?.entityId]
				.map(part => (typeof part === "string" || typeof part === "number" ? String(part) : ""))
				.filter(Boolean)
				.join(" ")
			console.warn(`[audit] skipped an evidence row${label ? ` (${label})` : ""}`)
			continue
		}
		published.push(row)
	}
	return published
}

export function mergeRecordedAndDerived(
	recorded: ListedAuditEvent[],
	derived: ListedAuditEvent[],
	limit: number
) {
	const covered = new Set(recorded.map(auditCoverageKey))
	const extra = derived.filter(event => !covered.has(auditCoverageKey(event)))
	return [...recorded, ...extra]
		.sort((left, right) => {
			const byTime = right.createdAt.localeCompare(left.createdAt)
			if (byTime !== 0) return byTime
			return right.id - left.id
		})
		.slice(0, limit)
}
