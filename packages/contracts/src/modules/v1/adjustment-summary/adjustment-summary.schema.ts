import { z } from "zod"

export const AdjustmentSummaryTypeSchema = z.enum([
	"all",
	"void",
	"sales_return",
	"debit_memo",
	"refund",
	"offline_sync",
])

export const AdjustmentSummaryQuerySchema = z.object({
	from: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
	to: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
	adjustmentType: AdjustmentSummaryTypeSchema.optional(),
	branchId: z.number().int().positive().nullable().optional(),
})

export const AdjustmentSummaryExportSchema = AdjustmentSummaryQuerySchema.extend({
	format: z.enum(["csv", "pdf"]),
})

export const AdjustmentSummaryRowSchema = z.object({
	adjustmentSn: z.string(),
	date: z.string(),
	type: z.string(),
	referenceInvoiceNo: z.string(),
	invoiceDate: z.string(),
	customer: z.string(),
	tin: z.string(),
	reason: z.string(),
	vatable: z.string(),
	vat: z.string(),
	exempt: z.string(),
	zeroRated: z.string(),
	totalAmount: z.string(),
	reversalJournal: z.string(),
	preparedBy: z.string(),
})

export const AdjustmentSummaryBranchSchema = z.object({
	id: z.number().int(),
	code: z.string(),
	name: z.string(),
})

export const AdjustmentSummarySchema = z.object({
	header: z.object({
		taxpayerName: z.string(),
		tin: z.string(),
		address: z.string(),
		period: z.string(),
		generatedAt: z.string(),
		user: z.string(),
	}),
	branches: z.array(AdjustmentSummaryBranchSchema),
	rows: z.array(AdjustmentSummaryRowSchema),
	totals: z.object({
		vatable: z.string(),
		vat: z.string(),
		exempt: z.string(),
		zeroRated: z.string(),
		totalAmount: z.string(),
	}),
})

export const AdjustmentSummaryFileSchema = z.object({
	filename: z.string(),
	contentType: z.string(),
	body: z.string(),
})
