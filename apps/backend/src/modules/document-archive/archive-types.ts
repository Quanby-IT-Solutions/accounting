import type { ReceiptPreviewData, ReceiptTemplateSettings } from "@repo/contracts/receipt-template"

export type DocumentKind = "invoice" | "payment-receipt" | "refund-receipt"
export interface DocumentSnapshot {
	version: 1
	receipt: ReceiptPreviewData
	template: ReceiptTemplateSettings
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
	claim(companyId?: string, id?: string): Promise<ArchiveJob | null>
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
}
