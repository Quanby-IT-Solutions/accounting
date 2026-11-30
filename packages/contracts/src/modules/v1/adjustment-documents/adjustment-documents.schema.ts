import { z } from "zod"

export const AdjustmentDocumentTypeSchema = z.enum([
	"cancelled_sale",
	"void",
	"sales_return",
	"refund",
	"correction",
	"debit_memo",
	"offline_sync",
])

export const AdjustmentDocumentSchema = z.object({
	id: z.number().int().positive(),
	documentNo: z.string(),
	documentType: AdjustmentDocumentTypeSchema,
	sourceModule: z.string(),
	sourceRecordId: z.string(),
	originalSalesInvoiceId: z.number().int().positive(),
	originalDocumentNo: z.string(),
	originalSnapshot: z.record(z.string(), z.unknown()),
	adjustmentSnapshot: z.record(z.string(), z.unknown()),
	canonicalJournalEntryId: z.number().int().positive().nullable(),
	issuedAt: z.string(),
	lastPrintedAt: z.string().nullable(),
	lastExportedAt: z.string().nullable(),
	printCount: z.number().int().nonnegative(),
})

export const AdjustmentDocumentIdSchema = z.object({ id: z.number().int().positive() })
export const RecordAdjustmentOutputSchema = z.object({
	id: z.number().int().positive(),
	action: z.enum(["print", "export"]),
})
