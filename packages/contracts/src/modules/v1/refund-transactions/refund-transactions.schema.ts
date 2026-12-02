import { z } from "zod"

const DateTimeStringSchema = z.string()
const MoneyStringSchema = z.string().min(1)

export const refundApprovalStatuses = ["pending", "approved", "rejected", "posted"] as const
export const RefundApprovalStatusSchema = z.enum(refundApprovalStatuses)

export const refundPostingStatuses = ["unposted", "posted"] as const
export const RefundPostingStatusSchema = z.enum(refundPostingStatuses)

export const RefundTransactionSchema = z.object({
	id: z.number().int().positive(),
	refundNo: z.string(),
	salesInvoiceId: z.number().int().positive(),
	originalReceiptNo: z.string(),
	originalInvoiceDate: DateTimeStringSchema,
	originalSaleReference: z.string(),
	customerName: z.string().nullable(),
	terminalId: z.number().int().positive().nullable(),
	branchId: z.number().int().positive().nullable(),
	refundReason: z.string(),
	refundMethod: z.enum(["cash", "card", "ewallet", "bank_transfer", "check", "credit"]),
	refundAmount: MoneyStringSchema,
	outputVatAmount: MoneyStringSchema,
	tenderReversalAmount: MoneyStringSchema,
	linkedReturnRef: z.string().nullable(),
	requestedById: z.string().nullable(),
	approvedById: z.string().nullable(),
	approvalStatus: RefundApprovalStatusSchema,
	postingStatus: RefundPostingStatusSchema,
	reversalJournalEntryId: z.number().int().positive().nullable(),
	reversalJournalRef: z.string().nullable(),
	adjustmentDocumentId: z.number().int().positive().nullable(),
	adjustmentDocumentNo: z.string().nullable(),
	originalNetAmount: MoneyStringSchema,
	refundableBalance: MoneyStringSchema,
	notes: z.string().nullable(),
	createdAt: DateTimeStringSchema,
	refundedAt: DateTimeStringSchema,
})

export const ListRefundTransactionsSchema = z.object({
	search: z.string().optional(),
	approvalStatus: RefundApprovalStatusSchema.optional(),
	postingStatus: RefundPostingStatusSchema.optional(),
	salesInvoiceId: z.number().int().positive().optional(),
	terminalId: z.number().int().positive().optional(),
	branchId: z.number().int().positive().optional(),
	refundMethod: z.enum(["cash", "card", "ewallet", "bank_transfer", "check", "credit"]).optional(),
})

export const RefundTransactionIdSchema = z.object({
	id: z.number().int().positive(),
})

export const RequestRefundTransactionSchema = z.object({
	requestId: z.string().uuid().optional(),
	salesInvoiceId: z.number().int().positive(),
	refundReason: z.string().min(1),
	refundMethod: z.enum(["cash", "card", "ewallet", "bank_transfer", "check", "credit"]),
	refundAmount: z.number().positive(),
	outputVatAmount: z.number().min(0).optional(),
	linkedReturnRef: z.string().optional(),
	requestedById: z.string().optional(),
	notes: z.string().optional(),
})

export const UpdateRefundTransactionSchema = z.object({
	id: z.number().int().positive(),
	refundReason: z.string().min(1).optional(),
	refundMethod: z.enum(["cash", "card", "ewallet", "bank_transfer", "check", "credit"]).optional(),
	refundAmount: z.number().positive().optional(),
	outputVatAmount: z.number().min(0).optional(),
	linkedReturnRef: z.string().optional(),
	notes: z.string().optional(),
})

export const ApproveRefundTransactionSchema = z.object({
	id: z.number().int().positive(),
	approvedById: z.string().optional(),
	notes: z.string().optional(),
})

export const RejectRefundTransactionSchema = z.object({
	id: z.number().int().positive(),
	rejectedById: z.string().optional(),
	reason: z.string().optional(),
})

export const PostRefundTransactionSchema = z.object({
	id: z.number().int().positive(),
	postedById: z.string().optional(),
	notes: z.string().optional(),
})

export type RefundTransaction = z.infer<typeof RefundTransactionSchema>
