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
