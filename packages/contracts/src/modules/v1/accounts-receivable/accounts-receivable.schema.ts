import { z } from "zod"

const DateStringSchema = z.string().regex(/^\d{4}-\d{2}-\d{2}$/)
const DateTimeStringSchema = z.string()
const MoneyStringSchema = z.string().min(1)
const QuantityStringSchema = z.string().min(1)
const AccountCodeSchema = z.string().min(1)

export const arInvoiceStatuses = ["Draft", "Sent", "Partially Paid", "Paid", "Overdue"] as const
export const ArInvoiceStatusSchema = z.enum(arInvoiceStatuses)

export const manualArInvoiceStatuses = ["Sent", "Overdue"] as const
export const ManualArInvoiceStatusSchema = z.enum(manualArInvoiceStatuses)

export const arPaymentMethods = ["Cash", "Check", "Bank Transfer", "ADA", "Electronic"] as const
export const ArPaymentMethodSchema = z.enum(arPaymentMethods)

export const arAgingBuckets = [
	"Current",
	"1-30 Days",
	"31-60 Days",
	"61-90 Days",
	"90+ Days",
] as const
export const ArAgingBucketSchema = z.enum(arAgingBuckets)

export const arCreditMemoStatuses = ["Draft", "Applied", "Voided"] as const
export const ArCreditMemoStatusSchema = z.enum(arCreditMemoStatuses)

export const customerArStatuses = ["cash_only", "good_standing", "watchlist", "blocked"] as const
export const CustomerArStatusSchema = z.enum(customerArStatuses)

export const ArInvoiceLineSchema = z.object({
	id: z.number(),
	lineNo: z.number(),
	description: z.string(),
	accountCode: z.string().nullable(),
	taxTypeId: z.number().int().positive().nullable(),
	quantity: QuantityStringSchema,
	unitPrice: MoneyStringSchema,
	lineTotal: MoneyStringSchema,
})

export const CreateArInvoiceLineSchema = z.object({
	description: z.string().min(1),
	accountCode: AccountCodeSchema.optional(),
	taxTypeId: z.number().int().positive().optional(),
	quantity: QuantityStringSchema,
	unitPrice: MoneyStringSchema,
})

export const ArPaymentSchema = z.object({
	id: z.number(),
	paymentDate: DateStringSchema.nullable(),
	amountPaid: MoneyStringSchema,
	paymentMethod: ArPaymentMethodSchema.nullable(),
	receiptNo: z.string().nullable(),
	recordedById: z.string().nullable(),
	createdAt: DateTimeStringSchema,
	updatedAt: DateTimeStringSchema,
})

export const ArInvoiceSchema = z.object({
	id: z.number(),
	invoiceNo: z.string(),
	customerId: z.number().int().positive().nullable(),
	memberCustomerName: z.string(),
	customerArStatus: CustomerArStatusSchema.nullable(),
	creditLimit: MoneyStringSchema,
	invoiceDate: DateStringSchema.nullable(),
	dueDate: DateStringSchema.nullable(),
	paymentTerms: z.string().nullable(),
	totalAmount: MoneyStringSchema,
	amountPaid: MoneyStringSchema,
	creditMemoAmount: MoneyStringSchema,
	balance: MoneyStringSchema,
	outstandingBalance: MoneyStringSchema,
	status: ArInvoiceStatusSchema,
	sourceSalesInvoiceId: z.number().int().positive().nullable(),
	sourceSalesInvoiceNo: z.string().nullable(),
	notes: z.string().nullable(),
	fiscalYear: z.string().nullable(),
	creditLimitExceeded: z.boolean(),
	creditLimitWarning: z.string().nullable(),
	daysOverdue: z.number().int().nonnegative(),
	agingBucket: ArAgingBucketSchema,
	createdAt: DateTimeStringSchema,
	updatedAt: DateTimeStringSchema,
	lineItems: z.array(ArInvoiceLineSchema),
	payments: z.array(ArPaymentSchema),
})

export const ListArInvoicesSchema = z.object({
	search: z.string().optional(),
	status: ArInvoiceStatusSchema.optional(),
	agingBucket: ArAgingBucketSchema.optional(),
	customerId: z.number().int().positive().optional(),
})

export const ArInvoiceIdSchema = z.object({
	id: z.number().int().positive(),
})

export const CreateArInvoiceSchema = z.object({
	customerId: z.number().int().positive(),
	memberCustomerName: z.string().min(1),
	invoiceDate: DateStringSchema,
	dueDate: DateStringSchema,
	paymentTerms: z.string().min(1),
	fiscalYear: z.string().optional(),
	sourceSalesInvoiceId: z.number().int().positive().optional(),
	notes: z.string().optional(),
	lineItems: z.array(CreateArInvoiceLineSchema).min(1),
})

export const UpdateArInvoiceSchema = z.object({
	id: z.number().int().positive(),
	customerId: z.number().int().positive(),
	memberCustomerName: z.string().min(1),
	invoiceDate: DateStringSchema,
	dueDate: DateStringSchema,
	paymentTerms: z.string().min(1),
	fiscalYear: z.string().optional(),
	notes: z.string().optional(),
	lineItems: z.array(CreateArInvoiceLineSchema).min(1),
})

export const SetArInvoiceStatusSchema = z.object({
	id: z.number().int().positive(),
	status: ManualArInvoiceStatusSchema,
})

export const RecordArPaymentSchema = z.object({
	id: z.number().int().positive(),
	paymentDate: DateStringSchema,
	amountPaid: MoneyStringSchema,
	paymentMethod: ArPaymentMethodSchema,
	receiptNo: z.string().optional(),
	recordedById: z.string().optional(),
})

export const ArCreditMemoSchema = z.object({
	id: z.number().int().positive(),
	memoNo: z.string(),
	invoiceId: z.number().int().positive(),
	customerId: z.number().int().positive().nullable(),
	memoDate: DateStringSchema.nullable(),
	amount: MoneyStringSchema,
	reason: z.string(),
	status: ArCreditMemoStatusSchema,
	notes: z.string().nullable(),
	createdById: z.string().nullable(),
	createdAt: DateTimeStringSchema,
	updatedAt: DateTimeStringSchema,
})

export const ListArCreditMemosSchema = z.object({
	search: z.string().optional(),
	invoiceId: z.number().int().positive().optional(),
	customerId: z.number().int().positive().optional(),
})

export const CreateArCreditMemoSchema = z.object({
	invoiceId: z.number().int().positive(),
	memoDate: DateStringSchema,
	amount: MoneyStringSchema,
	reason: z.string().min(1),
	notes: z.string().optional(),
	createdById: z.string().optional(),
})

export const ArAgingSummaryRowSchema = z.object({
	bucket: ArAgingBucketSchema,
	count: z.number().int().nonnegative(),
	totalOutstanding: MoneyStringSchema,
	invoices: z.array(ArInvoiceSchema),
})

export type ArInvoice = z.infer<typeof ArInvoiceSchema>
export type ArInvoiceLine = z.infer<typeof ArInvoiceLineSchema>
export type ArPayment = z.infer<typeof ArPaymentSchema>
export type ArInvoiceStatus = z.infer<typeof ArInvoiceStatusSchema>
export type ArPaymentMethod = z.infer<typeof ArPaymentMethodSchema>
export type ArAgingBucket = z.infer<typeof ArAgingBucketSchema>
export type CreateArInvoiceInput = z.infer<typeof CreateArInvoiceSchema>
export type UpdateArInvoiceInput = z.infer<typeof UpdateArInvoiceSchema>
export type RecordArPaymentInput = z.infer<typeof RecordArPaymentSchema>
export type ArCreditMemo = z.infer<typeof ArCreditMemoSchema>
export type ArCreditMemoStatus = z.infer<typeof ArCreditMemoStatusSchema>
