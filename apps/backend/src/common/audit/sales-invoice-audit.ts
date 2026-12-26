import { createHash } from "node:crypto"

import type { VatOnLocalSalesSummary, WithholdingTaxAllocation } from "@repo/contracts"
import type { AuditEventInput } from "@repo/db/audit-log"

import { philippineDateOnly } from "@/common/dates/philippine-business-date"
import { recordedInvoiceNo } from "@/utils/draft-invoice-number"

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
	withholdingTaxAllocation?: WithholdingTaxAllocation | null
	recordOrigin?: string | null
	transactionDate?: Date | null
	sourceReference?: string | null
	evidenceType?: string | null
	historicalFactsConfirmed?: boolean
	historicalReceivableConfirmed?: boolean
}

type LocalPostingEvidence = {
	lineCount: number
	recordOrigin: "system_issued" | "historical"
	documentDate: string
	postedAt: Date
	canonicalJournalEntryId: number
	archiveDocumentId: string | null
}

const ACTIVITY = {
	create: "Created",
	update: "Edited",
	post: "Posted",
	void: "Voided",
} as const

export function salesInvoiceAuditValues(invoice: SalesInvoiceAuditSource) {
	const values = {
		status: invoice.status,
		invoiceNo: invoice.invoiceNo,
		receiptNo: recordedInvoiceNo(null, invoice.receiptNo) || null,
		salesType: invoice.salesType ?? null,
		documentType: invoice.documentType ?? null,
		netAmount: invoice.netAmount ?? null,
		balanceDue: invoice.balanceDue ?? null,
		outputVatAmount: invoice.outputVatAmount ?? null,
		discountAmount: invoice.discountAmount ?? null,
		...(invoice.withholdingTaxAllocation
			? { withholdingTaxAllocation: invoice.withholdingTaxAllocation }
			: {}),
		branchId: invoice.branchId,
		terminalId: invoice.terminalId,
	}
	if (invoice.recordOrigin !== "historical") return values

	const { sourceReference, transactionDate, evidenceType } = invoice
	return {
		...values,
		recordOrigin: "historical",
		originalInvoiceNo: invoice.invoiceNo,
		originalDocumentDate: transactionDate ? philippineDateOnly(transactionDate) : null,
		evidenceType:
			evidenceType === "original_invoice" || evidenceType === "client_ledger_extract"
				? evidenceType
				: null,
		historicalFactsConfirmed: invoice.historicalFactsConfirmed === true,
		historicalReceivableConfirmed: invoice.historicalReceivableConfirmed === true,
		sourceReferenceSha256: sourceReference?.trim()
			? createHash("sha256").update(sourceReference).digest("hex")
			: null,
	}
}

export function salesInvoiceAuditEvent(input: {
	action: keyof typeof ACTIVITY
	invoice: SalesInvoiceAuditSource
	userId?: string | null
	before?: Record<string, unknown> | null
	posting?: LocalPostingEvidence
	draftLineCount?: number
	salesChannel?: "online" | "physical" | null
	vatOnLocalSalesEvidence?: {
		summary: VatOnLocalSalesSummary
		lineVatAmounts: Record<string, string>
	} | null
}): AuditEventInput {
	const reference = recordedInvoiceNo(input.invoice.invoiceNo, input.invoice.receiptNo) || null
	const posting = input.action === "post" ? input.posting : undefined
	const draft = input.action === "create" || input.action === "update"
	return {
		companyId: input.invoice.companyId,
		branchId: input.invoice.branchId,
		terminalId: input.invoice.terminalId,
		userId: input.userId ?? null,
		action: input.action,
		module: "sales-invoice",
		entityName: "sales_invoice",
		entityId: String(input.invoice.id),
		activity: `${ACTIVITY[input.action]} sales invoice ${reference ?? (draft ? `draft #${input.invoice.id}` : input.invoice.id)}`,
		reference,
		oldValues: input.before ?? null,
		newValues: {
			...salesInvoiceAuditValues(input.invoice),
			...((draft || input.action === "post") && input.salesChannel !== undefined
				? { salesChannel: input.salesChannel }
				: {}),
			...((draft || input.action === "post") && input.vatOnLocalSalesEvidence !== undefined
				? { vatOnLocalSalesEvidence: input.vatOnLocalSalesEvidence }
				: {}),
			...(draft && input.draftLineCount !== undefined
				? {
						validationScope: `local-invoice-${input.action}`,
						validationResult: "passed",
						validatedLineCount: input.draftLineCount,
					}
				: {}),
			...(posting
				? {
						validationScope: "local-invoice-posting",
						validationResult: "passed",
						validatedLineCount: posting.lineCount,
						recordOrigin: posting.recordOrigin,
						documentDate: posting.documentDate,
						postedAt: posting.postedAt.toISOString(),
						canonicalJournalEntryId: posting.canonicalJournalEntryId,
						archiveDocumentId: posting.archiveDocumentId,
					}
				: {}),
		},
	}
}
