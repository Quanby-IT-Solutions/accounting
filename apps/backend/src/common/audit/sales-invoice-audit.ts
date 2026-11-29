import type { AuditEventInput } from "@repo/db/audit-log"

export type SalesInvoiceAuditSource = {
	id: number
	companyId: string
	branchId: number | null
	terminalId: number | null
	invoiceNo: string | null
	receiptNo?: string | null
	status: string
	salesType?: string | null
	documentType?: string | null
	netAmount?: string | null
	balanceDue?: string | null
	outputVatAmount?: string | null
	discountAmount?: string | null
}

const ACTIVITY = {
	create: "Created",
	update: "Edited",
	post: "Posted",
	void: "Voided",
} as const

export function salesInvoiceAuditValues(invoice: SalesInvoiceAuditSource) {
	return {
		status: invoice.status,
		invoiceNo: invoice.invoiceNo,
		receiptNo: invoice.receiptNo ?? null,
		salesType: invoice.salesType ?? null,
		documentType: invoice.documentType ?? null,
		netAmount: invoice.netAmount ?? null,
		balanceDue: invoice.balanceDue ?? null,
		outputVatAmount: invoice.outputVatAmount ?? null,
		discountAmount: invoice.discountAmount ?? null,
		branchId: invoice.branchId,
		terminalId: invoice.terminalId,
	}
}

export function salesInvoiceAuditEvent(input: {
	action: keyof typeof ACTIVITY
	invoice: SalesInvoiceAuditSource
	userId?: string | null
	before?: Record<string, unknown> | null
}): AuditEventInput {
	const reference = input.invoice.invoiceNo?.trim() || input.invoice.receiptNo?.trim() || null
	return {
		companyId: input.invoice.companyId,
		branchId: input.invoice.branchId,
		terminalId: input.invoice.terminalId,
		userId: input.userId ?? null,
		action: input.action,
		module: "sales-invoice",
		entityName: "sales_invoice",
		entityId: String(input.invoice.id),
		activity: `${ACTIVITY[input.action]} sales invoice ${reference ?? input.invoice.id}`,
		reference,
		oldValues: input.before ?? null,
		newValues: salesInvoiceAuditValues(input.invoice),
	}
}
