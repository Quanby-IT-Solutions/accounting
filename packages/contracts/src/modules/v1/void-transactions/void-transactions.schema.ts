import { z } from "zod"

const DateTimeStringSchema = z.string()
const MoneyStringSchema = z.string().min(1)

export const voidApprovalStatuses = ["pending", "approved", "rejected", "posted"] as const
export const VoidApprovalStatusSchema = z.enum(voidApprovalStatuses)

export const VoidTransactionSchema = z.object({
	id: z.number().int().positive(),
	voidNo: z.string(),
	salesInvoiceId: z.number().int().positive(),
	originalReceiptNo: z.string(),
	originalInvoiceDate: DateTimeStringSchema,
	originalSaleReference: z.string(),
	terminalId: z.number().int().positive().nullable(),
	branchId: z.number().int().positive().nullable(),
	voidReason: z.string(),
	requestedById: z.string().nullable(),
	approvedById: z.string().nullable(),
	approvalStatus: VoidApprovalStatusSchema,
	reversalJournalEntryId: z.number().int().positive().nullable(),
	reversalJournalRef: z.string().nullable(),
	adjustmentDocumentId: z.number().int().positive().nullable(),
	adjustmentDocumentNo: z.string().nullable(),
	originalNetAmount: MoneyStringSchema,
	notes: z.string().nullable(),
	createdAt: DateTimeStringSchema,
	voidedAt: DateTimeStringSchema,
})

export const ListVoidTransactionsSchema = z.object({
	search: z.string().optional(),
	approvalStatus: VoidApprovalStatusSchema.optional(),
	salesInvoiceId: z.number().int().positive().optional(),
	terminalId: z.number().int().positive().optional(),
	branchId: z.number().int().positive().optional(),
})

export const VoidTransactionIdSchema = z.object({
	id: z.number().int().positive(),
})

export const RequestVoidTransactionSchema = z.object({
	salesInvoiceId: z.number().int().positive(),
	voidReason: z.string().min(1),
	requestedById: z.string().optional(),
	notes: z.string().optional(),
})

export const UpdateVoidTransactionSchema = z.object({
	id: z.number().int().positive(),
	voidReason: z.string().min(1).optional(),
	notes: z.string().optional(),
})

export const ApproveVoidTransactionSchema = z.object({
	id: z.number().int().positive(),
	approvedById: z.string().optional(),
	notes: z.string().optional(),
})

export const RejectVoidTransactionSchema = z.object({
	id: z.number().int().positive(),
	rejectedById: z.string().optional(),
	reason: z.string().optional(),
})

export const PostVoidTransactionSchema = z.object({
	id: z.number().int().positive(),
	postedById: z.string().optional(),
	notes: z.string().optional(),
})

export type VoidTransaction = z.infer<typeof VoidTransactionSchema>
