import { z } from "zod"

const DateTimeStringSchema = z.string()
const MoneyStringSchema = z.string().min(1)

export const salesReturnApprovalStatuses = ["pending", "approved", "rejected", "posted"] as const
export const SalesReturnApprovalStatusSchema = z.enum(salesReturnApprovalStatuses)

export const salesReturnPostingStatuses = ["unposted", "posted"] as const
export const SalesReturnPostingStatusSchema = z.enum(salesReturnPostingStatuses)

export const salesReturnConditions = ["good", "damaged", "defective", "expired"] as const
export const SalesReturnConditionSchema = z.enum(salesReturnConditions)

export const CreditMemoKindSchema = z.enum(["quantity_return", "price_reduction"])

export const SalesReturnSchema = z.object({
	id: z.number().int().positive(),
	returnNo: z.string(),
	memoKind: CreditMemoKindSchema,
	salesInvoiceId: z.number().int().positive(),
	salesInvoiceLineId: z.number().int().positive().nullable(),
	originalReceiptNo: z.string(),
	originalInvoiceDate: DateTimeStringSchema,
	originalSaleReference: z.string(),
	customerName: z.string().nullable(),
	terminalId: z.number().int().positive().nullable(),
	branchId: z.number().int().positive().nullable(),
	itemName: z.string(),
	quantitySold: z.string(),
	quantityReturned: z.string(),
	eligibleQuantity: z.string(),
	itemCondition: SalesReturnConditionSchema,
	restock: z.boolean(),
	returnReason: z.string(),
	returnAmount: MoneyStringSchema,
	outputVatAmount: MoneyStringSchema,
	linkedRefundId: z.number().int().positive().nullable(),
	linkedRefundRef: z.string().nullable(),
	creditMemoRef: z.string().nullable(),
	requestedById: z.string().nullable(),
	approvedById: z.string().nullable(),
	approvalStatus: SalesReturnApprovalStatusSchema,
	postingStatus: SalesReturnPostingStatusSchema,
	reversalJournalEntryId: z.number().int().positive().nullable(),
	reversalJournalRef: z.string().nullable(),
	adjustmentDocumentId: z.number().int().positive().nullable(),
	adjustmentDocumentNo: z.string().nullable(),
	originalNetAmount: MoneyStringSchema,
	returnableAmount: MoneyStringSchema,
	notes: z.string().nullable(),
	createdAt: DateTimeStringSchema,
	returnedAt: DateTimeStringSchema,
})

export const ListSalesReturnsSchema = z.object({
	search: z.string().optional(),
	approvalStatus: SalesReturnApprovalStatusSchema.optional(),
	postingStatus: SalesReturnPostingStatusSchema.optional(),
	itemCondition: SalesReturnConditionSchema.optional(),
	salesInvoiceId: z.number().int().positive().optional(),
	terminalId: z.number().int().positive().optional(),
	branchId: z.number().int().positive().optional(),
})

export const SalesReturnIdSchema = z.object({
	id: z.number().int().positive(),
})

export const RequestSalesReturnSchema = z.object({
	salesInvoiceId: z.number().int().positive(),
	salesInvoiceLineId: z.number().int().positive().optional(),
	returnReason: z.string().trim().min(1),
	memoKind: CreditMemoKindSchema.optional(),
	requestId: z.string().uuid().optional(),
	quantityReturned: z.number().min(0),
	itemCondition: SalesReturnConditionSchema,
	restock: z.boolean().optional(),
	returnAmount: z.number().positive(),
	outputVatAmount: z.number().min(0).optional(),
	linkedRefundId: z.number().int().positive().optional(),
	creditMemoRef: z.string().optional(),
	requestedById: z.string().optional(),
	notes: z.string().optional(),
})

export const UpdateSalesReturnSchema = z.object({
	id: z.number().int().positive(),
	returnReason: z.string().min(1).optional(),
	memoKind: CreditMemoKindSchema.optional(),
	quantityReturned: z.number().min(0).optional(),
	itemCondition: SalesReturnConditionSchema.optional(),
	restock: z.boolean().optional(),
	returnAmount: z.number().positive().optional(),
	outputVatAmount: z.number().min(0).optional(),
	linkedRefundId: z.number().int().positive().nullable().optional(),
	creditMemoRef: z.string().optional(),
	notes: z.string().optional(),
})

export const ApproveSalesReturnSchema = z.object({
	id: z.number().int().positive(),
	approvedById: z.string().optional(),
	notes: z.string().optional(),
})

export const RejectSalesReturnSchema = z.object({
	id: z.number().int().positive(),
	rejectedById: z.string().optional(),
	reason: z.string().optional(),
})

export const PostSalesReturnSchema = z.object({
	id: z.number().int().positive(),
	postedById: z.string().optional(),
	notes: z.string().optional(),
})

export type SalesReturn = z.infer<typeof SalesReturnSchema>
