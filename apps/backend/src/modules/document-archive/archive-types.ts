import type { WithholdingTaxAllocation } from "@repo/contracts"
import type { ReceiptPreviewData, ReceiptTemplateSettings } from "@repo/contracts/receipt-template"
import type { VatOnLocalSalesSummary } from "@repo/contracts/src/modules/v1/sales-invoice-official-receipt/sales-invoice-official-receipt.schema"

import type { ArchiveFailure } from "./archive-failure"
import type { ArchiveRetentionMetadata } from "./archive-retention"

export type DocumentKind = "invoice" | "payment-receipt" | "refund-receipt"
export type InvoicePostingCostLine = {
	lineNo: number
	quantity: string
	costAmount: string
	inventoryAccountId: number | null
	cogsAccountId: number | null
	inventoryAccountCode: string | null
	cogsAccountCode: string | null
}
export type InvoicePostingCosts = {
	protocol: "invoice-posting-cost-v1"
	companyId: string
	invoiceId: number
	journalEntryId: number
	lines: Array<InvoicePostingCostLine & { invoiceLineId: number }>
}
export type ArchivedInvoiceEisLine = {
	lineNo: number
	eisItemName?: string
	description: string
	unit: string
	quantity: string
	taxType: string | null
	revenueAmount: string
	outputVatAmount: string
	localSalesVatAmount?: string
	eisNetBase?: string | null
	eisNetDiscount?: string | null
	eisStatutoryDiscountAmount?: string
	eisDiscountCategory?: string
	eisTaxSales?: string
}
export type ArchivedInvoiceEisPostingFacts = {
	netAmount: string
	outputVatAmount: string
	vatableAmount: string
	vatExemptAmount: string
	zeroRatedAmount: string
	withholdingTax: string
	withholdingTaxAllocation?: WithholdingTaxAllocation
	vatOnLocalSales?: VatOnLocalSalesSummary
	lines: readonly ArchivedInvoiceEisLine[]
}
export type ArchivedInvoiceEisSource = {
	version: 1
	profile: "issued-invoice-sales-reporting-v1"
	invoice: Omit<ArchivedInvoiceEisPostingFacts, "lines"> & {
		id: number
		companyId: string
		documentNo: string
		documentType: string
		transactionDate: string
		sellerVatRegistrationType: string
	}
	seller: {
		tin: string
		branchCode: string
		registeredName: string
		businessName: string
		email: string
		address: string
		ptuNo: string
		eInvoicePermitNo: string
	}
	buyer: { name: string; businessName: string; tin: string; email: string; address: string }
	lines: ArchivedInvoiceEisLine[]
}
export interface DocumentSnapshot {
	version: 1
	/** Same-transaction source IDs on new captures only; legacy snapshots remain untouched. */
	sourceIdentity?: {
		companyId: string
		invoiceId: number
		branchId: number | null
		paymentId: number | null
	}
	receipt: ReceiptPreviewData
	template: ReceiptTemplateSettings
	/** Original posting facts, captured only during first issuance; never rebuilt from catalog costs. */
	postingCosts?: InvoicePostingCosts
	/** Exact, allowlisted reporting facts captured in the original electronic issuance transaction. */
	eisSource?: ArchivedInvoiceEisSource
	/** Preview-only CAS documents frozen at issuance when the saved invoice can be mapped. */
	frozenCasPreview?: {
		profile: "cas-v2.2"
		workbookSha256: string
		rawDocuments: string[]
	}
	/** Added only to a new rendition; the referenced frozen source is never updated. */
	qrRendition?: {
		protocol:
			| "invoice-qr-rendition-v1"
			| "invoice-qr-rendition-v2"
			| "invoice-qr-rendition-v3"
			| "invoice-qr-rendition-v4"
			| "invoice-qr-rendition-v5"
			| "invoice-qr-rendition-v6"
			| "invoice-qr-rendition-v7"
		sourceDocumentId: string
		sourceSnapshotSha256: string
		invoiceQrUrl: string
	}
	payment?: {
		id: number
		amount: string
		amountTendered: string
		change: string
		balanceBefore: string
		balanceAfter: string
		invoiceTotal: string
		referenceNo: string | null
		method: string
	}
}
export interface ArchiveJob {
	/** Why the last try stopped, in fixed words. Set before `fail`. */
	failure?: ArchiveFailure
	id: string
	companyId: string
	invoiceId: number
	paymentId: number | null
	kind: DocumentKind
	event: string
	documentNumber: string
	storageKey: string
	snapshot: DocumentSnapshot
	leaseToken: string
	attempts: number
	pdfBytes: Buffer | null
	pdfSha256: string | null
	byteSize: number | null
}
export interface ArchiveRepository {
	claim(companyId?: string, id?: string, immediate?: boolean): Promise<ArchiveJob | null>
	checkpoint(job: ArchiveJob, bytes: Buffer, sha256: string): Promise<boolean>
	complete(job: ArchiveJob): Promise<boolean>
	fail(job: ArchiveJob): Promise<void>
}
export interface DocumentMetadata {
	id: string
	kind: DocumentKind
	event: string
	status: "pending" | "ready"
	documentNumber: string
	invoiceId: number
	paymentId: number | null
	createdAt: string
	readyAt: string | null
	attempts: number
	lastErrorCode: string | null
	retention: ArchiveRetentionMetadata
}
