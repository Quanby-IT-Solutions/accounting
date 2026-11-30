import { z } from "zod"

const DateTimeStringSchema = z.string()
const MoneyStringSchema = z.string().min(1)

export const paymentTenderTypes = [
	"cash",
	"card",
	"bank_transfer",
	"ewallet",
	"check",
	"mixed_tender",
	"on_account",
] as const
export const PaymentTenderTypeSchema = z.enum(paymentTenderTypes)

export const paymentPostingStatuses = ["posted", "refund"] as const
export const PaymentPostingStatusSchema = z.enum(paymentPostingStatuses)

export const reconciliationStatuses = ["pending", "reconciled"] as const
export const ReconciliationStatusSchema = z.enum(reconciliationStatuses)

export const PaymentSchema = z.object({
	id: z.number().int().positive(),
	paymentCode: z.string(),
	salesInvoiceId: z.number().int().positive().nullable(),
	receiptType: z.enum(["official_receipt", "collection_receipt", "acknowledgement_receipt"]),
	saleReference: z.string(),
	receiptNo: z.string(),
	invoiceNo: z.string().nullable(),
	primaryDocumentNo: z.string(),
	customerId: z.number().int().positive().nullable(),
	customerName: z.string().nullable(),
	tenderType: PaymentTenderTypeSchema,
	amountTendered: MoneyStringSchema,
	amountApplied: MoneyStringSchema,
	withholdingApplied: MoneyStringSchema,
	changeAmount: MoneyStringSchema,
	balanceDueAfter: MoneyStringSchema,
	referenceNo: z.string().nullable(),
	bankName: z.string().nullable(),
	terminalId: z.number().int().positive().nullable(),
	branchId: z.number().int().positive().nullable(),
	reconciliationStatus: ReconciliationStatusSchema,
	status: PaymentPostingStatusSchema,
	canonicalJournalEntryId: z.number().int().positive().nullable(),
	batchNo: z.string().nullable(),
	bookRecordIds: z.array(z.number().int().positive()),
	notes: z.string().nullable(),
	createdAt: DateTimeStringSchema,
	receivedAt: DateTimeStringSchema.optional(),
})

export const ListPaymentsSchema = z.object({
	search: z.string().optional(),
	status: PaymentPostingStatusSchema.optional(),
	tenderType: PaymentTenderTypeSchema.optional(),
	reconciliationStatus: ReconciliationStatusSchema.optional(),
	salesInvoiceId: z.number().int().positive().optional(),
	customerId: z.number().int().positive().optional(),
	receiptType: z
		.enum(["official_receipt", "collection_receipt", "acknowledgement_receipt"])
		.optional(),
})

export const PaymentIdSchema = z.object({
	id: z.number().int().positive(),
})

export const UpdateReconciliationSchema = z.object({
	id: z.number().int().positive(),
	reconciliationStatus: ReconciliationStatusSchema,
})

export const CreatePaymentSchema = z.object({
	receivedDate: z
		.string()
		.regex(/^\d{4}-\d{2}-\d{2}$/)
		.optional(),
	salesInvoiceId: z.number().int().positive(),
	tenderType: PaymentTenderTypeSchema,
	receiptType: z.enum(["official_receipt", "collection_receipt"]).optional(),
	amountTendered: MoneyStringSchema,
	amountApplied: MoneyStringSchema.optional(),
	withholdingApplied: z
		.string()
		.regex(
			/^\d+(?:\.\d{1,2})?$/,
			"Withholding applied must be a nonnegative amount with at most two decimal places."
		)
		.optional(),
	referenceNo: z.string().optional(),
	bankName: z.string().optional(),
	notes: z.string().optional(),
	receivedById: z.string().optional(),
})

export const RecordQlegalPaymentSchema = z.object({
	externalPaymentId: z.string().min(1).max(160),
	salesInvoiceId: z.number().int().positive().optional(),
	externalInvoiceId: z.string().min(1).max(160).optional(),
	tenderType: PaymentTenderTypeSchema,
	amountTendered: MoneyStringSchema,
	amountApplied: MoneyStringSchema.optional(),
	referenceNo: z.string().optional(),
	bankName: z.string().optional(),
	notes: z.string().optional(),
	receivedById: z.string().optional(),
})

export const CreateAcknowledgementReceiptSchema = z.object({
	receivedDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
	customerId: z.number().int().positive().optional(),
	payerName: z.string().trim().min(1).max(180),
	payerTin: z.string().trim().max(60).optional(),
	payerAddress: z.string().trim().max(300).optional(),
	description: z.string().trim().min(1).max(240),
	tenderType: PaymentTenderTypeSchema,
	amount: z
		.string()
		.regex(
			/^\d+(?:\.\d{1,2})?$/,
			"Amount must be a positive amount with at most two decimal places."
		),
	referenceNo: z.string().optional(),
	bankName: z.string().optional(),
	creditAccountId: z.number().int().positive(),
	receivedById: z.string().optional(),
})

export const ReversePaymentSchema = z.object({
	id: z.number().int().positive(),
	reason: z.string().optional(),
	reversedById: z.string().optional(),
})

export type CreateAcknowledgementReceiptInput = z.infer<typeof CreateAcknowledgementReceiptSchema>
export type Payment = z.infer<typeof PaymentSchema>
export type PaymentTenderType = z.infer<typeof PaymentTenderTypeSchema>
export type RecordQlegalPaymentInput = z.infer<typeof RecordQlegalPaymentSchema>
