export const CASCADE_ENTITY_TYPES = [
	"sales_invoice",
	"sales_payment",
	"ap_supplier_invoice",
	"ap_voucher",
	"ap_purchase_order",
	"sales_return",
	"refund_transaction",
	"sales_discount",
	"void_transaction",
	"billing_record",
	"looseleaf_source_document",
	"gl_journal_entry",
	"customer",
] as const

export type CascadeEntityType = (typeof CASCADE_ENTITY_TYPES)[number]

export type CascadeWarningCode = "closed_period" | "z_locked" | "z_filed" | "filed_bir"

export interface CascadeRequest {
	entityType: CascadeEntityType
	id: string
}

export interface SourcePair {
	module: string
	recordId: string
}

export interface SalesInvoiceRow {
	id: number
	companyId: string
	receiptNo: string
	invoiceNo: string | null
	status: string
	netAmount: string
	amountPaid: string
	balanceDue: string
	zReadingId: number | null
	lockedAt: Date | string | null
	branchId?: number | null
	customerId?: number | null
}

export interface SalesInvoiceLineRow {
	id: number
	salesInvoiceId: number
	description?: string | null
	lineNo?: number | null
}

export interface PaymentRow {
	id: number
	salesInvoiceId: number
	amount: string
	referenceNo: string | null
	status: string
	reversalJournalEntryId?: number | null
}

export interface DiscountRow {
	id: number
	salesInvoiceId: number
	referenceNo?: string | null
	reversalOfId?: number | null
	amount?: string | null
}

export interface VoidRow {
	id: number
	salesInvoiceId: number
	voidNo: string
}

export interface RefundRow {
	id: number
	salesInvoiceId: number
	refundNo: string
	refundAmount: string
	reason?: string | null
	refundedAt?: Date | string | null
	reversalJournalEntryId?: number | null
}

export interface ReturnRow {
	id: number
	salesInvoiceId: number
	returnNo: string
	returnAmount: string
	reason?: string | null
	returnedAt?: Date | string | null
	linkedRefundId?: number | null
	reversalJournalEntryId?: number | null
}

export interface AdjustmentRow {
	id: number
	companyId?: string | null
	documentNo: string
	sourceModule: string
	sourceRecordId: string
	originalSalesInvoiceId: number
	correctsAdjustmentDocumentId?: number | null
}

export interface DocumentRow {
	id: string
	companyId?: string | null
	invoiceId: number
	paymentId?: number | null
	documentNumber: string
	kind?: string | null
	pdfBytes?: unknown
	pdfSha256?: string | null
	storageKey?: string | null
	snapshot?: unknown
}

export interface JournalRow {
	id: number
	companyId?: string | null
	referenceNo: string
	period: string
	fiscalYear: string
	entryDate?: Date | string | null
	sourceModule?: string | null
	sourceDocumentType?: string | null
	sourceDocumentId?: string | null
	reversedEntryId?: number | null
	isManual?: boolean | null
	customerId?: number | null
	status?: string | null
}

export interface JournalLineRow {
	id: number
	entryId: number
	lineNo?: number | null
}

export interface BatchRow {
	id: number
	companyId?: string | null
	batchNo: string
	sourceModule: string
	sourceDocumentType?: string | null
	sourceRecordId: string
	journalEntryId?: number | null
}

export interface BatchLineRow {
	id: number
	batchId: number
}

export interface BatchAuditRow {
	id: number
	batchId: number
	action?: string | null
}

export interface LooseleafRow {
	id: number
	companyId: string
	journalKind: string
	referenceNo: string
	sourceModule?: string | null
	sourceRecordId?: string | null
	canonicalJournalEntryId?: number | null
	reversalOfId?: number | null
	invoiceNo?: string | null
}

export interface LegacyJournalRow {
	id: number
	companyId?: string | null
	entryNo: string
	sourceModule: string
	sourceDocumentType: string
	sourceDocumentId: string
	reversedEntryId?: number | null
}

export interface LegacyLineRow {
	id: number
	journalEntryId: number
}

export interface ApInvoiceRow {
	id: number
	companyId?: string | null
	invoiceNo: string
	purchaseOrderId?: number | null
	totalAmount: string
	amountPaid: string
	balanceDue: string
	paymentStatus?: string | null
}

export interface ApLineRow {
	id: number
	supplierInvoiceId: number
	description?: string | null
}

export interface VoucherRow {
	id: number
	companyId?: string | null
	voucherNo: string
	supplierInvoiceId?: number | null
	purchaseOrderId?: number | null
	amount: string
	status: string
}

export interface PoRow {
	id: number
	companyId?: string | null
	poNo: string
	totalAmount: string
	amountPaid: string
	balanceDue: string
	paymentStatus?: string | null
}

export interface PoLineRow {
	id: number
	purchaseOrderId: number
	description?: string | null
}

export interface FwtEventRow {
	id: number
	journalLineId: number
	purchaseInvoiceId?: number | null
}

export interface FwtRemittanceRow {
	id: number
	journalLineId: number
}

export interface FwtReviewRow {
	id: number
	eventId: number
}

export interface EwtDetailRow {
	id: number
	invoiceId?: number | null
	returnId?: number | null
	atc?: string | null
}

export interface EwtReturnRow {
	id: number
	companyId?: string | null
	formType?: string | null
	status?: string | null
	filingDate?: Date | string | null
}

export interface BirLineRow {
	id: number
	reportRunId: number
	sourceBookRecordId?: number | null
}

export interface BirRunRow {
	id: number
	companyId?: string | null
	reportType?: string | null
	status?: string | null
}

export interface BirFormRow {
	id: number
	companyId?: string | null
	formNumber?: string | null
	formType?: string | null
	status?: string | null
	filedAt?: Date | string | null
	formData?: unknown
}

export interface GlPeriodRow {
	id: number
	companyId?: string | null
	fiscalYear: string
	periodNo?: number | null
	label: string
	status: string
}

export interface ZReadingRow {
	id: number
	reportNo?: string | null
	closeStatus?: string | null
	filedAt?: Date | string | null
}

export interface BillingRow {
	id: number
	billNo: string
	status?: string | null
	totalAmount?: string | null
}

export interface BillingLineRow {
	id: number
	billingRecordId: number
	description?: string | null
}

export interface BillingCollectionRow {
	id: number
	billingRecordId: number
	receiptNo?: string | null
	amountCollected?: string | null
}

export interface CustomerRow {
	id: number
	companyId: string
	customerNo: string
	name?: string | null
	isProtected?: boolean | null
}

export interface CascadeTables {
	salesInvoices: SalesInvoiceRow[]
	salesInvoiceLines: SalesInvoiceLineRow[]
	salesPayments: PaymentRow[]
	salesDiscounts: DiscountRow[]
	voidTransactions: VoidRow[]
	refundTransactions: RefundRow[]
	salesReturns: ReturnRow[]
	adjustmentDocuments: AdjustmentRow[]
	transactionDocuments: DocumentRow[]
	glJournalEntries: JournalRow[]
	glJournalEntryLines: JournalLineRow[]
	journalBatches: BatchRow[]
	journalBatchLines: BatchLineRow[]
	journalBatchAuditEvents: BatchAuditRow[]
	looseleafSourceDocuments: LooseleafRow[]
	legacyJournalEntries: LegacyJournalRow[]
	legacyJournalLines: LegacyLineRow[]
	apSupplierInvoices: ApInvoiceRow[]
	apSupplierInvoiceLines: ApLineRow[]
	apVouchers: VoucherRow[]
	apPurchaseOrders: PoRow[]
	apPurchaseOrderLines: PoLineRow[]
	finalWithholdingEvents: FwtEventRow[]
	finalWithholdingRemittances: FwtRemittanceRow[]
	finalWithholdingQuarterReviews: FwtReviewRow[]
	ewtReturnDetails: EwtDetailRow[]
	ewtReturns: EwtReturnRow[]
	birReportLines: BirLineRow[]
	birReportRuns: BirRunRow[]
	birFormRecords: BirFormRow[]
	glPeriods: GlPeriodRow[]
	zReadings: ZReadingRow[]
	billingRecords: BillingRow[]
	billingRecordLines: BillingLineRow[]
	billingCollections: BillingCollectionRow[]
	customers: CustomerRow[]
}

export interface PlannedRow {
	table: string
	id: string
	documentNumber: string | null
	description: string
}

export interface CascadeOperation {
	type: "delete" | "update"
	table: string
	ids: string[]
	changes?: Record<string, unknown>
	rows: PlannedRow[]
	oldValues: Record<string, unknown>[]
	activity: string
}

export interface CascadeReference {
	entityType: string
	entityId: string
	documentNumber: string
	description: string
}

export interface CascadePlan {
	missing: boolean
	blocked: boolean
	blockReason: string | null
	entityType: CascadeEntityType
	entityId: string
	documentNumber: string
	label: string
	resolvedFrom: {
		entityType: CascadeEntityType
		entityId: string
		documentNumber: string | null
	} | null
	warnings: Array<{ code: CascadeWarningCode; message: string }>
	notes: string[]
	references: CascadeReference[]
	rows: PlannedRow[]
	operations: CascadeOperation[]
}

export function emptyCascadeTables(): CascadeTables {
	return {
		salesInvoices: [],
		salesInvoiceLines: [],
		salesPayments: [],
		salesDiscounts: [],
		voidTransactions: [],
		refundTransactions: [],
		salesReturns: [],
		adjustmentDocuments: [],
		transactionDocuments: [],
		glJournalEntries: [],
		glJournalEntryLines: [],
		journalBatches: [],
		journalBatchLines: [],
		journalBatchAuditEvents: [],
		looseleafSourceDocuments: [],
		legacyJournalEntries: [],
		legacyJournalLines: [],
		apSupplierInvoices: [],
		apSupplierInvoiceLines: [],
		apVouchers: [],
		apPurchaseOrders: [],
		apPurchaseOrderLines: [],
		finalWithholdingEvents: [],
		finalWithholdingRemittances: [],
		finalWithholdingQuarterReviews: [],
		ewtReturnDetails: [],
		ewtReturns: [],
		birReportLines: [],
		birReportRuns: [],
		birFormRecords: [],
		glPeriods: [],
		zReadings: [],
		billingRecords: [],
		billingRecordLines: [],
		billingCollections: [],
		customers: [],
	}
}

const SECRET_KEY =
	/password|secret|token|signature|pdfbytes|pdfsha|storagekey|leasetoken|attachmentkey|proofattachment|cardholder|snapshot/i

/** Audit copies omit credentials, rendered PDFs, and bulky document snapshots. */
export function sanitizeAuditValues(row: object): Record<string, unknown> {
	const out: Record<string, unknown> = {}
	for (const [key, value] of Object.entries(row as Record<string, unknown>)) {
		if (SECRET_KEY.test(key)) continue
		if (typeof value === "bigint") continue
		if (typeof Buffer !== "undefined" && Buffer.isBuffer(value)) continue
		if (value instanceof Uint8Array) continue
		if (value instanceof Date) {
			out[key] = value.toISOString()
			continue
		}
		out[key] = value ?? null
	}
	return out
}

export function pairKey(pair: SourcePair) {
	return `${pair.module}\u0000${pair.recordId}`
}

export function exists<T>(value: T | null | undefined): value is T {
	return value !== null && value !== undefined
}
