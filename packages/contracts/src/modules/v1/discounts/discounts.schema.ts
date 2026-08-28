import { z } from "zod"

const DateTimeStringSchema = z.string()
const MoneyStringSchema = z.string().min(1)

export const discountTypes = [
	"senior_citizen",
	"pwd",
	"national_athlete_coach",
	"solo_parent",
] as const
export const DiscountTypeSchema = z.enum(discountTypes)

export const discountStatuses = ["pending_approval", "applied", "reversed"] as const
export const DiscountStatusSchema = z.enum(discountStatuses)

export const statutoryDiscountTypes = ["senior_citizen", "pwd"] as const
export const StatutoryDiscountTypeSchema = z.enum(statutoryDiscountTypes)

export const DiscountSchema = z.object({
	id: z.number().int().positive(),
	discountCode: z.string(),
	salesInvoiceId: z.number().int().positive(),
	saleReference: z.string(),
	receiptNo: z.string(),
	customerId: z.number().int().positive().nullable(),
	customerName: z.string().nullable(),
	discountConfigId: z.number().int().positive().nullable(),
	discountType: DiscountTypeSchema,
	statutoryCategory: z.string().nullable(),
	beneficiaryName: z.string().nullable(),
	beneficiaryIdNo: z.string().nullable(),
	beneficiaryEvidence: z.string().nullable(),
	discountBasis: z.string().nullable(),
	referenceNo: z.string().nullable(),
	rate: MoneyStringSchema,
	amount: MoneyStringSchema,
	vatImpactAmount: MoneyStringSchema,
	status: DiscountStatusSchema,
	approvalReference: z.string().nullable(),
	approvedById: z.string().nullable(),
	requiresApproval: z.boolean(),
	isPostedLocked: z.boolean(),
	notes: z.string().nullable(),
	createdAt: DateTimeStringSchema,
})

export const ListDiscountsSchema = z.object({
	search: z.string().optional(),
	status: DiscountStatusSchema.optional(),
	discountType: DiscountTypeSchema.optional(),
	salesInvoiceId: z.coerce.number().int().positive().optional(),
	customerId: z.coerce.number().int().positive().optional(),
})

export const DiscountIdSchema = z.object({
	id: z.coerce.number().int().positive(),
})

export const CreateDiscountSchema = z.object({
	salesInvoiceId: z.number().int().positive(),
	discountType: DiscountTypeSchema,
	discountConfigId: z.number().int().positive().optional(),
	rate: MoneyStringSchema.optional(),
	amount: MoneyStringSchema.optional(),
	beneficiaryName: z.string().optional(),
	beneficiaryIdNo: z.string().optional(),
	referenceNo: z.string().optional(),
	beneficiaryEvidence: z.string().optional(),
	discountBasis: z.string().optional(),
	notes: z.string().optional(),
	requestedById: z.string().optional(),
})

export const UpdateDiscountSchema = z.object({
	id: z.coerce.number().int().positive(),
	rate: MoneyStringSchema.optional(),
	amount: MoneyStringSchema.optional(),
	beneficiaryName: z.string().optional(),
	beneficiaryIdNo: z.string().optional(),
	referenceNo: z.string().optional(),
	beneficiaryEvidence: z.string().optional(),
	discountBasis: z.string().optional(),
	notes: z.string().optional(),
})

export const ApproveDiscountSchema = z.object({
	id: z.coerce.number().int().positive(),
	approvedById: z.string().optional(),
	approvalReference: z.string().optional(),
	notes: z.string().optional(),
})

export const RejectDiscountSchema = z.object({
	id: z.coerce.number().int().positive(),
	rejectedById: z.string().optional(),
	reason: z.string().optional(),
})

export const ReverseDiscountSchema = z.object({
	id: z.coerce.number().int().positive(),
	reversedById: z.string().optional(),
	reason: z.string().optional(),
})

export type Discount = z.infer<typeof DiscountSchema>
export type DiscountType = z.infer<typeof DiscountTypeSchema>
export type DiscountStatus = z.infer<typeof DiscountStatusSchema>
export type ListDiscountsInput = z.infer<typeof ListDiscountsSchema>
export type CreateDiscountInput = z.infer<typeof CreateDiscountSchema>
export type UpdateDiscountInput = z.infer<typeof UpdateDiscountSchema>
export type ApproveDiscountInput = z.infer<typeof ApproveDiscountSchema>
export type RejectDiscountInput = z.infer<typeof RejectDiscountSchema>
export type ReverseDiscountInput = z.infer<typeof ReverseDiscountSchema>
