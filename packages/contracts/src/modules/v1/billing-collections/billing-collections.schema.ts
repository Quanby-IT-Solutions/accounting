import { z } from "zod"

const DateStringSchema = z.string().regex(/^\d{4}-\d{2}-\d{2}$/)
const DateTimeStringSchema = z.string()
const MoneyStringSchema = z.string().min(1)

export const billingRecordStatuses = ["Draft", "Sent", "Partially Paid", "Paid", "Overdue"] as const
export const BillingRecordStatusSchema = z.enum(billingRecordStatuses)

export const manualBillingRecordStatuses = ["Sent", "Overdue"] as const
export const ManualBillingRecordStatusSchema = z.enum(manualBillingRecordStatuses)

export const billingCollectionPaymentMethods = [
	"Cash",
	"Check",
	"Bank Transfer",
	"ADA",
	"Electronic",
] as const
export const BillingCollectionPaymentMethodSchema = z.enum(billingCollectionPaymentMethods)

export const BillingRecordLineSchema = z.object({
	id: z.number(),
	lineNo: z.number(),
	description: z.string(),
	amount: MoneyStringSchema,
})

export const CreateBillingRecordLineSchema = z.object({
	description: z.string().min(1),
	amount: MoneyStringSchema,
})

export const BillingRecordCollectionEntrySchema = z.object({
	id: z.number(),
	collectionDate: DateStringSchema.nullable(),
	amountCollected: MoneyStringSchema,
	paymentMethod: BillingCollectionPaymentMethodSchema.nullable(),
	receiptNo: z.string().nullable(),
	recordedById: z.string().nullable(),
	createdAt: DateTimeStringSchema,
	updatedAt: DateTimeStringSchema,
})

export const BillingCollectionSchema = z.object({
	id: z.number(),
	billingRecordId: z.number(),
	billNo: z.string(),
	payeeName: z.string(),
	fundCode: z.string(),
	paymentReferenceNo: z.string().nullable(),
	billingStatus: BillingRecordStatusSchema,
	collectionDate: DateStringSchema.nullable(),
	amountCollected: MoneyStringSchema,
	paymentMethod: BillingCollectionPaymentMethodSchema.nullable(),
	receiptNo: z.string().nullable(),
	recordedById: z.string().nullable(),
	createdAt: DateTimeStringSchema,
	updatedAt: DateTimeStringSchema,
})

export const BillingRecordSchema = z.object({
	id: z.number(),
	billNo: z.string(),
	payeeName: z.string(),
	fundCode: z.string(),
	totalAmount: MoneyStringSchema,
	amountCollected: MoneyStringSchema,
	outstandingBalance: MoneyStringSchema,
	dueDate: DateStringSchema.nullable(),
	paymentReferenceNo: z.string().nullable(),
	status: BillingRecordStatusSchema,
	fiscalYear: z.string().nullable(),
	daysOverdue: z.number().int().nonnegative(),
	lastCollectionDate: DateStringSchema.nullable(),
	createdAt: DateTimeStringSchema,
	updatedAt: DateTimeStringSchema,
	lineItems: z.array(BillingRecordLineSchema),
	collections: z.array(BillingRecordCollectionEntrySchema),
})

export const ListBillingRecordsSchema = z.object({
	search: z.string().optional(),
	status: BillingRecordStatusSchema.optional(),
})

export const BillingRecordIdSchema = z.object({
	id: z.number().int().positive(),
})

export const CreateBillingRecordSchema = z.object({
	payeeName: z.string().min(1),
	fundCode: z.string().min(1),
	dueDate: DateStringSchema,
	fiscalYear: z.string().optional(),
	lineItems: z.array(CreateBillingRecordLineSchema).min(1),
})

export const UpdateBillingRecordSchema = z.object({
	id: z.number().int().positive(),
	payeeName: z.string().min(1),
	fundCode: z.string().min(1),
	dueDate: DateStringSchema,
	fiscalYear: z.string().optional(),
	lineItems: z.array(CreateBillingRecordLineSchema).min(1),
})

export const SetBillingRecordStatusSchema = z.object({
	id: z.number().int().positive(),
	status: ManualBillingRecordStatusSchema,
})

export const ListBillingCollectionsSchema = z.object({
	search: z.string().optional(),
	billingRecordId: z.number().int().positive().optional(),
})

export const CreateBillingCollectionSchema = z.object({
	billingRecordId: z.number().int().positive(),
	collectionDate: DateStringSchema,
	amountCollected: MoneyStringSchema,
	paymentMethod: BillingCollectionPaymentMethodSchema,
	receiptNo: z.string().optional(),
	recordedById: z.string().optional(),
})

export type BillingRecord = z.infer<typeof BillingRecordSchema>
export type BillingRecordLine = z.infer<typeof BillingRecordLineSchema>
export type BillingRecordCollectionEntry = z.infer<typeof BillingRecordCollectionEntrySchema>
export type BillingCollection = z.infer<typeof BillingCollectionSchema>
export type BillingRecordStatus = z.infer<typeof BillingRecordStatusSchema>
export type BillingCollectionPaymentMethod = z.infer<typeof BillingCollectionPaymentMethodSchema>
export type CreateBillingRecordInput = z.infer<typeof CreateBillingRecordSchema>
export type UpdateBillingRecordInput = z.infer<typeof UpdateBillingRecordSchema>
export type CreateBillingCollectionInput = z.infer<typeof CreateBillingCollectionSchema>
