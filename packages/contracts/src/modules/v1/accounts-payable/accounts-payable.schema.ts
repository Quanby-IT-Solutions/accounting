import { z } from "zod"

const DateStringSchema = z.string().regex(/^\d{4}-\d{2}-\d{2}$/)
const DateTimeStringSchema = z.string()
const MoneyStringSchema = z.string().min(1)
const QuantityStringSchema = z.string().min(1)
const AccountCodeSchema = z.string().min(1)

export const apInvoiceStatuses = ["Pending", "Matched", "For Payment", "Paid", "Disputed"] as const
export const ApInvoiceStatusSchema = z.enum(apInvoiceStatuses)

export const apPaymentMethods = ["Electronic", "Manual Disbursement Voucher"] as const
export const ApPaymentMethodSchema = z.enum(apPaymentMethods)

export const ApInvoiceLineSchema = z.object({
	id: z.number(),
	lineNo: z.number(),
	description: z.string(),
	accountCode: z.string().nullable(),
	taxTypeId: z.number().int().positive().nullable(),
	quantity: QuantityStringSchema,
	unitPrice: MoneyStringSchema,
	lineTotal: MoneyStringSchema,
	remarks: z.string().nullable(),
})

export const CreateApInvoiceLineSchema = z.object({
	description: z.string().min(1),
	accountCode: AccountCodeSchema.optional(),
	taxTypeId: z.number().int().positive().optional(),
	quantity: QuantityStringSchema,
	unitPrice: MoneyStringSchema,
	remarks: z.string().optional(),
})

export const ApPaymentSchema = z.object({
	id: z.number(),
	paymentDate: DateStringSchema.nullable(),
	amountPaid: MoneyStringSchema,
	paymentMethod: ApPaymentMethodSchema.nullable(),
	bankReference: z.string().nullable(),
	recordedById: z.string().nullable(),
	createdAt: DateTimeStringSchema,
	updatedAt: DateTimeStringSchema,
})

export const ApInvoiceSchema = z.object({
	id: z.number(),
	invoiceNo: z.string(),
	supplierId: z.number().nullable(),
	supplierName: z.string(),
	poReference: z.string().nullable(),
	invoiceDate: DateStringSchema.nullable(),
	dueDate: DateStringSchema.nullable(),
	totalAmount: MoneyStringSchema,
	status: ApInvoiceStatusSchema,
	fiscalYear: z.string().nullable(),
	discrepancyNotes: z.string().nullable(),
	createdAt: DateTimeStringSchema,
	updatedAt: DateTimeStringSchema,
	lineItems: z.array(ApInvoiceLineSchema),
	payments: z.array(ApPaymentSchema),
})

export const ListApInvoicesSchema = z.object({
	search: z.string().optional(),
	status: ApInvoiceStatusSchema.optional(),
	supplierId: z.number().int().positive().optional(),
})

export const ApInvoiceIdSchema = z.object({
	id: z.number().int().positive(),
})

export const CreateApInvoiceSchema = z.object({
	supplierId: z.number().int().positive(),
	poReference: z.string().min(1),
	invoiceDate: DateStringSchema,
	dueDate: DateStringSchema,
	fiscalYear: z.string().optional(),
	lineItems: z.array(CreateApInvoiceLineSchema).min(1),
})

export const UpdateApInvoiceSchema = z.object({
	id: z.number().int().positive(),
	supplierId: z.number().int().positive(),
	poReference: z.string().min(1),
	invoiceDate: DateStringSchema,
	dueDate: DateStringSchema,
	fiscalYear: z.string().optional(),
	lineItems: z.array(CreateApInvoiceLineSchema).min(1),
})

export const SetApInvoiceStatusSchema = z.object({
	id: z.number().int().positive(),
	status: ApInvoiceStatusSchema,
	discrepancyNotes: z.string().optional(),
	updatedById: z.string().optional(),
})

export const RecordApPaymentSchema = z.object({
	id: z.number().int().positive(),
	paymentDate: DateStringSchema,
	paymentMethod: ApPaymentMethodSchema,
	bankReference: z.string().optional(),
	recordedById: z.string().optional(),
})

export type ApInvoice = z.infer<typeof ApInvoiceSchema>
export type ApInvoiceLine = z.infer<typeof ApInvoiceLineSchema>
export type ApPayment = z.infer<typeof ApPaymentSchema>
export type CreateApInvoiceInput = z.infer<typeof CreateApInvoiceSchema>
export type UpdateApInvoiceInput = z.infer<typeof UpdateApInvoiceSchema>
