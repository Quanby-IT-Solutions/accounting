import { z } from "zod"

const DateTimeStringSchema = z.string()
const MoneyStringSchema = z.string()
export const ApDateInputSchema = z.union([z.iso.date(), z.iso.datetime({ offset: true })])

export const apPurchaseOrderStatuses = ["draft", "approved", "closed", "cancelled"] as const
export const ApPurchaseOrderStatusSchema = z.enum(apPurchaseOrderStatuses)

export const apInvoiceApprovals = ["pending", "approved", "disputed", "cancelled"] as const
export const ApInvoiceApprovalSchema = z.enum(apInvoiceApprovals)

export const apInvoiceDiscrepancies = [
	"none",
	"quantity",
	"price",
	"tax",
	"missing_receipt",
	"duplicate",
] as const
export const ApInvoiceDiscrepancySchema = z.enum(apInvoiceDiscrepancies)

export const apPostingStatuses = ["unposted", "posted", "reversed"] as const
export const ApPostingStatusSchema = z.enum(apPostingStatuses)

export const apInvoicePaymentStatuses = ["for_payment", "paid"] as const
export const ApInvoicePaymentStatusSchema = z.enum(apInvoicePaymentStatuses)

export const apVoucherStatuses = ["draft", "approved", "paid", "cancelled", "reversed"] as const
export const ApVoucherStatusSchema = z.enum(apVoucherStatuses)

// ── Purchase Orders ──────────────────────────────────────────────────────────

export const ApLineSchema = z.object({
	id: z.number().int().positive(),
	lineNo: z.number().int(),
	atc: z.string().nullable().optional(),
	description: z.string(),
	quantity: MoneyStringSchema,
	unitCost: MoneyStringSchema,
	taxAmount: MoneyStringSchema,
	withholdingAmount: MoneyStringSchema.optional(),
	lineTotal: MoneyStringSchema,
})

export const ApPurchaseOrderSchema = z.object({
	id: z.number().int().positive(),
	branchId: z.number().int().positive().nullable(),
	poNo: z.string(),
	hasLinkedInvoice: z.boolean(),
	referenceNo: z.string().nullable(),
	supplierId: z.number().int().positive().nullable(),
	supplierName: z.string().nullable(),
	supplierTin: z.string().nullable(),
	poDate: DateTimeStringSchema,
	expectedDelivery: DateTimeStringSchema.nullable(),
	dueDate: DateTimeStringSchema.nullable(),
	status: ApPurchaseOrderStatusSchema,
	grossAmount: MoneyStringSchema,
	taxAmount: MoneyStringSchema,
	withholdingAmount: MoneyStringSchema.optional(),
	totalAmount: MoneyStringSchema,
	amountPaid: MoneyStringSchema,
	balanceDue: MoneyStringSchema,
	paymentStatus: ApInvoicePaymentStatusSchema,
	attachmentKey: z.string().nullable(),
	attachmentUrl: z.string().nullable(),
	attachmentFileName: z.string().nullable(),
	attachmentMimeType: z.string().nullable(),
	attachmentSize: z.number().int().nonnegative().nullable(),
	notes: z.string().nullable(),
	lineCount: z.number().int(),
	lines: z.array(ApLineSchema),
	createdAt: DateTimeStringSchema,
})

export const CreateApLineSchema = z.object({
	description: z.string().min(1),
	quantity: z.number().positive(),
	unitCost: z.number().min(0),
	taxAmount: z.number().min(0).optional(),
	withholdingAmount: z.number().min(0).optional(),
	atc: z.string().trim().toUpperCase().min(1).max(5).optional(),
})

export const CreateApPurchaseOrderSchema = z.object({
	supplierId: z.number().int().positive(),
	referenceNo: z.string().trim().min(1).optional(),
	poDate: ApDateInputSchema.optional(),
	expectedDelivery: ApDateInputSchema.optional(),
	dueDate: ApDateInputSchema.optional(),
	attachmentKey: z.string().min(1).optional(),
	attachmentUrl: z.string().min(1).optional(),
	attachmentFileName: z.string().min(1).optional(),
	attachmentMimeType: z.string().min(1).optional(),
	attachmentSize: z.number().int().nonnegative().optional(),
	notes: z.string().optional(),
	lines: z.array(CreateApLineSchema).min(1),
	inputVatAccountId: z.number().int().positive().optional(),
	saveInputVatAccount: z.boolean().optional(),
	withholdingPayableAccountId: z.number().int().positive().optional(),
	saveWithholdingAccount: z.boolean().optional(),
	createdById: z.string().optional(),
})

export const ApPurchaseOrderIdSchema = z.object({ id: z.number().int().positive() })

export const ApprovePurchaseOrderSchema = z.object({
	id: z.number().int().positive(),
	actorById: z.string().optional(),
})

export const ListApPurchaseOrdersSchema = z.object({
	search: z.string().optional(),
	status: ApPurchaseOrderStatusSchema.optional(),
	supplierId: z.number().int().positive().optional(),
	forInvoice: z.boolean().optional(),
})

// ── Supplier Invoices ────────────────────────────────────────────────────────

export const ApSupplierInvoiceSchema = z.object({
	id: z.number().int().positive(),
	branchId: z.number().int().positive().nullable(),
	invoiceNo: z.string(),
	/** Retained for old invoices; new classification is stored on each invoice line. */
	atc: z.string().nullable().optional(),
	historicalRecord: z.boolean().default(false),
	historicalBuyerVatRegistrationType: z.enum(["vat", "non_vat"]).nullable().default(null),
	historicalFactsConfirmed: z.boolean().default(false),
	historicalPayableConfirmed: z.boolean().default(false),
	supplierId: z.number().int().positive().nullable(),
	supplierName: z.string().nullable(),
	supplierTin: z.string().nullable(),
	invoiceDate: DateTimeStringSchema,
	dueDate: DateTimeStringSchema.nullable(),
	purchaseOrderId: z.number().int().positive().nullable(),
	purchaseOrderNo: z.string().nullable(),
	hasReceipt: z.boolean(),
	grossAmount: MoneyStringSchema,
	taxAmount: MoneyStringSchema,
	withholdingAmount: MoneyStringSchema.optional(),
	totalAmount: MoneyStringSchema,
	amountPaid: MoneyStringSchema,
	balanceDue: MoneyStringSchema,
	paymentStatus: ApInvoicePaymentStatusSchema,
	approvalStatus: ApInvoiceApprovalSchema,
	postingStatus: ApPostingStatusSchema,
	discrepancyStatus: ApInvoiceDiscrepancySchema,
	discrepancyNotes: z.string().nullable(),
	journalEntryId: z.number().int().positive().nullable(),
	journalEntryRef: z.string().nullable(),
	canonicalJournalEntryId: z.number().int().positive().nullable(),
	batchNo: z.string().nullable(),
	bookRecordIds: z.array(z.number().int().positive()),
	attachmentKey: z.string().nullable(),
	attachmentUrl: z.string().nullable(),
	attachmentFileName: z.string().nullable(),
	attachmentMimeType: z.string().nullable(),
	attachmentSize: z.number().int().nonnegative().nullable(),
	notes: z.string().nullable(),
	lineCount: z.number().int(),
	lines: z.array(ApLineSchema),
	createdAt: DateTimeStringSchema,
})

export const ApCashDisbursementSchema = z.object({
	paymentMethod: z.enum(["cash", "card", "bank_transfer", "check", "ewallet"]),
	paymentReference: z.string().trim().min(1).optional(),
	paidAt: ApDateInputSchema.optional(),
	proofAttachmentKey: z.string().min(1).optional(),
	proofAttachmentFileName: z.string().min(1).optional(),
	proofAttachmentMimeType: z.string().min(1).optional(),
	proofAttachmentSize: z
		.number()
		.int()
		.positive()
		.max(5 * 1024 * 1024)
		.optional(),
})

export const CreateApSupplierInvoiceSchema = z
	.object({
		supplierId: z.number().int().positive(),
		invoiceNo: z.string().min(1),
		invoiceDate: ApDateInputSchema.optional(),
		dueDate: ApDateInputSchema.optional(),
		historicalRecord: z.boolean().optional(),
		historicalBuyerVatRegistrationType: z.enum(["vat", "non_vat"]).optional(),
		purchaseOrderId: z.number().int().positive().optional(),
		hasReceipt: z.boolean().optional(),
		lines: z.array(CreateApLineSchema).min(1),
		attachmentKey: z.string().min(1).optional(),
		attachmentUrl: z.string().min(1).optional(),
		attachmentFileName: z.string().min(1).optional(),
		attachmentMimeType: z.string().min(1).optional(),
		attachmentSize: z.number().int().nonnegative().optional(),
		notes: z.string().optional(),
		createdById: z.string().optional(),
		inputVatAccountId: z.number().int().positive().optional(),
		saveInputVatAccount: z.boolean().optional(),
		withholdingPayableAccountId: z.number().int().positive().optional(),
		saveWithholdingAccount: z.boolean().optional(),
		cashDisbursement: ApCashDisbursementSchema.optional(),
	})
	.superRefine((input, context) => {
		if (!input.historicalRecord && !input.cashDisbursement)
			context.addIssue({
				code: "custom",
				path: ["cashDisbursement"],
				message: "Enter the cash disbursement for this purchase invoice.",
			})
		if (input.historicalRecord && input.cashDisbursement)
			context.addIssue({
				code: "custom",
				path: ["cashDisbursement"],
				message:
					"Historical records must be reviewed before recording an actual payment in Payments.",
			})
		if (input.historicalRecord && !input.invoiceDate)
			context.addIssue({
				code: "custom",
				path: ["invoiceDate"],
				message: "The original invoice date is required for a historical record.",
			})
		if (input.historicalRecord && input.lines.some(line => line.taxAmount === undefined))
			context.addIssue({
				code: "custom",
				path: ["lines"],
				message:
					"Enter the tax amount shown by the source for every historical line, including zero.",
			})
		if (
			input.historicalRecord &&
			input.lines.some(
				line =>
					Number(line.quantity.toFixed(4)) !== line.quantity ||
					Number(line.unitCost.toFixed(2)) !== line.unitCost ||
					(line.taxAmount !== undefined && Number(line.taxAmount.toFixed(2)) !== line.taxAmount)
			)
		)
			context.addIssue({
				code: "custom",
				path: ["lines"],
				message:
					"Historical quantities support four decimal places; source prices and tax support two. Values must be preserved without rounding.",
			})
	})

export const ApSupplierInvoiceIdSchema = z.object({ id: z.number().int().positive() })

export const ApproveSupplierInvoiceSchema = z.object({
	id: z.number().int().positive(),
	actorById: z.string().optional(),
	historicalFactsConfirmed: z.literal(true).optional(),
	historicalPayableConfirmed: z.literal(true).optional(),
	historicalBuyerVatRegistrationType: z.enum(["vat", "non_vat"]).optional(),
	attachmentKey: z.string().min(1).optional(),
	attachmentFileName: z.string().min(1).optional(),
	attachmentMimeType: z.string().min(1).optional(),
	attachmentSize: z
		.number()
		.int()
		.positive()
		.max(5 * 1024 * 1024)
		.optional(),
})

export const DisputeSupplierInvoiceSchema = z.object({
	id: z.number().int().positive(),
	reason: z.string().optional(),
	actorById: z.string().optional(),
})

export const PostSupplierInvoiceSchema = z.object({
	id: z.number().int().positive(),
	actorById: z.string().optional(),
	inputVatAccountId: z.number().int().positive().optional(),
	saveInputVatAccount: z.boolean().optional(),
})

export const ApPostingAccountSchema = z.object({
	id: z.number().int().positive(),
	accountCode: z.string(),
	accountName: z.string(),
	accountType: z.string(),
})

export const ApPostingAccountsSchema = z.object({
	accounts: z.array(ApPostingAccountSchema),
	inputVatAccountId: z.number().int().positive().nullable(),
	expenseAccountId: z.number().int().positive().nullable(),
	apControlAccountId: z.number().int().positive().nullable(),
	withholdingPayableAccountId: z.number().int().positive().nullable(),
})

export const CancelSupplierInvoiceSchema = z.object({
	id: z.number().int().positive(),
	reason: z.string().optional(),
	actorById: z.string().optional(),
})

export const ListApSupplierInvoicesSchema = z.object({
	search: z.string().optional(),
	supplierId: z.number().int().positive().optional(),
})

export const ListApExpensesSchema = z
	.object({
		dateFrom: z.iso.date().optional(),
		dateTo: z.iso.date().optional(),
	})
	.refine(input => !input.dateFrom || !input.dateTo || input.dateFrom <= input.dateTo, {
		path: ["dateTo"],
		message: "The end date must be on or after the start date.",
	})

export const ApExpenseSchema = z.object({
	id: z.number().int().positive(),
	invoiceId: z.number().int().positive(),
	invoiceNo: z.string(),
	supplierName: z.string().nullable(),
	postingDate: z.iso.date(),
	journalReference: z.string(),
	accountCode: z.string(),
	accountName: z.string(),
	description: z.string(),
	debitAmount: MoneyStringSchema,
	creditAmount: MoneyStringSchema,
})

// ── Vouchers / Payments ──────────────────────────────────────────────────────

export const ApVoucherSchema = z.object({
	id: z.number().int().positive(),
	branchId: z.number().int().positive().nullable(),
	voucherNo: z.string(),
	supplierInvoiceId: z.number().int().positive().nullable(),
	supplierInvoiceNo: z.string().nullable(),
	purchaseOrderId: z.number().int().positive().nullable(),
	purchaseOrderNo: z.string().nullable(),
	sourceType: z.enum(["invoice", "purchase_order"]),
	sourceNo: z.string(),
	supplierAdvanceAccountId: z.number().int().positive().nullable(),
	supplierName: z.string().nullable(),
	amount: MoneyStringSchema,
	status: ApVoucherStatusSchema,
	paymentMethod: z.string().nullable(),
	paymentReference: z.string().nullable(),
	paymentBank: z.string().nullable(),
	approvedByName: z.string().nullable(),
	approvedAt: DateTimeStringSchema.nullable(),
	proofAttachmentKey: z.string().nullable().optional(),
	proofAttachmentFileName: z.string().nullable().optional(),
	proofAttachmentMimeType: z.string().nullable().optional(),
	proofAttachmentSize: z
		.number()
		.int()
		.positive()
		.max(5 * 1024 * 1024)
		.nullable()
		.optional(),
	voucherJournalRef: z.string().nullable(),
	paymentJournalRef: z.string().nullable(),
	canonicalJournalEntryId: z.number().int().positive().nullable(),
	batchNo: z.string().nullable(),
	bookRecordIds: z.array(z.number().int().positive()),
	paidAt: DateTimeStringSchema.nullable(),
	notes: z.string().nullable(),
	createdAt: DateTimeStringSchema,
})

export const CreateApVoucherSchema = z
	.object({
		supplierAdvanceAccountId: z.number().int().positive().optional(),
		withholdingPayableAccountId: z.number().int().positive().optional(),
		saveWithholdingAccount: z.boolean().optional(),
		supplierInvoiceId: z.number().int().positive().optional(),
		purchaseOrderId: z.number().int().positive().optional(),
		amount: z.number().positive().optional(),
		paymentMethod: z.string().optional(),
		paymentReference: z.string().optional(),
		paymentBank: z.string().trim().max(160).optional(),
		proofAttachmentKey: z.string().min(1).optional(),
		proofAttachmentFileName: z.string().min(1).optional(),
		proofAttachmentMimeType: z.string().min(1).optional(),
		proofAttachmentSize: z
			.number()
			.int()
			.positive()
			.max(5 * 1024 * 1024)
			.optional(),
		// Post the actual invoice settlement or purchase-order supplier advance immediately.
		payImmediately: z.boolean().optional(),
		paidAt: ApDateInputSchema.optional(),
		notes: z.string().optional(),
		actorById: z.string().optional(),
	})
	.refine(
		input =>
			Number(input.supplierInvoiceId !== undefined) +
				Number(input.purchaseOrderId !== undefined) ===
			1,
		{ message: "Choose exactly one purchase invoice or purchase order." }
	)

export const ApVoucherIdSchema = z.object({ id: z.number().int().positive() })

export const PayApVoucherSchema = z.object({
	supplierAdvanceAccountId: z.number().int().positive().optional(),
	withholdingPayableAccountId: z.number().int().positive().optional(),
	saveWithholdingAccount: z.boolean().optional(),
	id: z.number().int().positive(),
	amount: z.number().positive().optional(),
	paymentMethod: z.string().optional(),
	paymentReference: z.string().optional(),
	paymentBank: z.string().trim().max(160).optional(),
	proofAttachmentKey: z.string().min(1).optional(),
	proofAttachmentFileName: z.string().min(1).optional(),
	proofAttachmentMimeType: z.string().min(1).optional(),
	proofAttachmentSize: z
		.number()
		.int()
		.positive()
		.max(5 * 1024 * 1024)
		.optional(),
	actorById: z.string().optional(),
	paidAt: ApDateInputSchema.optional(),
})

export const ReverseApVoucherSchema = z.object({
	id: z.number().int().positive(),
	reason: z.string().optional(),
	actorById: z.string().optional(),
})

export const ListApVouchersSchema = z.object({
	search: z.string().optional(),
	status: ApVoucherStatusSchema.optional(),
	supplierInvoiceId: z.number().int().positive().optional(),
	purchaseOrderId: z.number().int().positive().optional(),
})

export type ApPurchaseOrder = z.infer<typeof ApPurchaseOrderSchema>
export type ApSupplierInvoice = z.infer<typeof ApSupplierInvoiceSchema>
export type ApVoucher = z.infer<typeof ApVoucherSchema>
