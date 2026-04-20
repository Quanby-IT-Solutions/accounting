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
	memberCustomerName: z.string(),
	creditLimit: MoneyStringSchema,
	invoiceDate: DateStringSchema.nullable(),
	dueDate: DateStringSchema.nullable(),
	paymentTerms: z.string().nullable(),
	totalAmount: MoneyStringSchema,
	amountPaid: MoneyStringSchema,
	outstandingBalance: MoneyStringSchema,
	status: ArInvoiceStatusSchema,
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
})

export const ArInvoiceIdSchema = z.object({
	id: z.number().int().positive(),
})

export const CreateArInvoiceSchema = z.object({
	memberCustomerName: z.string().min(1),
	creditLimit: MoneyStringSchema,
	invoiceDate: DateStringSchema,
	dueDate: DateStringSchema,
	paymentTerms: z.string().min(1),
	fiscalYear: z.string().optional(),
	lineItems: z.array(CreateArInvoiceLineSchema).min(1),
})

export const UpdateArInvoiceSchema = z.object({
	id: z.number().int().positive(),
	memberCustomerName: z.string().min(1),
	creditLimit: MoneyStringSchema,
	invoiceDate: DateStringSchema,
	dueDate: DateStringSchema,
	paymentTerms: z.string().min(1),
	fiscalYear: z.string().optional(),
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

export type ArInvoice = z.infer<typeof ArInvoiceSchema>
export type ArInvoiceLine = z.infer<typeof ArInvoiceLineSchema>
export type ArPayment = z.infer<typeof ArPaymentSchema>
export type ArInvoiceStatus = z.infer<typeof ArInvoiceStatusSchema>
export type ArPaymentMethod = z.infer<typeof ArPaymentMethodSchema>
export type ArAgingBucket = z.infer<typeof ArAgingBucketSchema>
export type CreateArInvoiceInput = z.infer<typeof CreateArInvoiceSchema>
export type UpdateArInvoiceInput = z.infer<typeof UpdateArInvoiceSchema>
export type RecordArPaymentInput = z.infer<typeof RecordArPaymentSchema>
