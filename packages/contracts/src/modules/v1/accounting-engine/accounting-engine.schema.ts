import { z } from "zod"

const DateTimeStringSchema = z.string()
const MoneyStringSchema = z.string().min(1)

// Source modules the engine accepts journal-generating transactions from.
export const AccountingSourceModuleSchema = z.enum([
	"sales",
	"payments",
	"discounts",
	"voids",
	"refunds",
	"returns",
	"accounts-payable",
	"accounts-receivable",
	"billing",
	"treasury",
	"tax-management",
	"manual",
])

export const AccountingBatchStatusSchema = z.enum([
	"queued",
	"posted",
	"reviewed",
	"exception",
	"closed",
])

// Exception classes raised during generation / posting validation.
export const AccountingExceptionTypeSchema = z.enum([
	"incomplete_source",
	"missing_mapping",
	"unbalanced",
	"duplicate",
	"closed_period",
	"posting_error",
])

export const JournalBatchLineInputSchema = z.object({
	accountCode: z.string().min(1),
	debit: MoneyStringSchema,
	credit: MoneyStringSchema,
	memo: z.string().optional(),
})

export const JournalBatchLineSchema = z.object({
	id: z.number(),
	lineNo: z.number().int().positive(),
	accountId: z.number().int().positive().nullable(),
	accountCode: z.string().nullable(),
	accountTitle: z.string().nullable(),
	debit: MoneyStringSchema,
	credit: MoneyStringSchema,
	memo: z.string().nullable(),
})

export const JournalBatchSchema = z.object({
	id: z.number(),
	batchNo: z.string(),
	sourceModule: z.string(),
	sourceRecordId: z.string(),
	sourceReference: z.string().nullable(),
	status: AccountingBatchStatusSchema,
	totalDebit: MoneyStringSchema,
	totalCredit: MoneyStringSchema,
	journalEntryId: z.number().int().positive().nullable(),
	exceptionType: AccountingExceptionTypeSchema.nullable(),
	exceptionReason: z.string().nullable(),
	retryReason: z.string().nullable(),
	retryCount: z.number().int().nonnegative(),
	generatedById: z.string().nullable(),
	generatedByName: z.string().nullable(),
	generatedAt: DateTimeStringSchema,
	postedAt: DateTimeStringSchema.nullable(),
	createdAt: DateTimeStringSchema,
	updatedAt: DateTimeStringSchema,
})

export const JournalBatchAuditEventSchema = z.object({
	id: z.number(),
	action: z.string(),
	detail: z.string().nullable(),
	actorId: z.string().nullable(),
	actorName: z.string().nullable(),
	createdAt: DateTimeStringSchema,
})

export const JournalBatchDetailSchema = JournalBatchSchema.extend({
	lines: z.array(JournalBatchLineSchema),
	auditTrail: z.array(JournalBatchAuditEventSchema),
})

export const ListJournalBatchesSchema = z.object({
	search: z.string().optional(),
	status: AccountingBatchStatusSchema.optional(),
	sourceModule: AccountingSourceModuleSchema.optional(),
})

export const JournalBatchIdSchema = z.object({
	// GET path param arrives as a string; coerce so /batches/{id} validates.
	id: z.coerce.number().int().positive(),
})

export const GenerateJournalBatchSchema = z.object({
	companyId: z.string().min(1).optional(),
	branchId: z.number().int().positive().optional(),
	sourceModule: AccountingSourceModuleSchema,
	sourceDocumentType: z.string().min(1).optional(),
	sourceRecordId: z.string().min(1),
	sourceReference: z.string().optional(),
	entryDate: z.string().optional(),
	// Status of the originating document — generation is blocked unless the
	// source is in a complete/postable state.
	sourceStatus: z.string().optional(),
	description: z.string().min(1),
	lines: z.array(JournalBatchLineInputSchema).min(2),
})

export const PostJournalBatchSchema = z.object({
	id: z.number().int().positive(),
	period: z.string().optional(),
})

export const RetryJournalBatchSchema = z.object({
	id: z.number().int().positive(),
	reason: z.string().min(1),
	// Optional corrected lines to regenerate with.
	lines: z.array(JournalBatchLineInputSchema).min(2).optional(),
})

export const SetJournalBatchStatusSchema = z.object({
	id: z.number().int().positive(),
	status: z.enum(["reviewed", "closed"]),
})

export type AccountingSourceModule = z.infer<typeof AccountingSourceModuleSchema>
export type AccountingBatchStatus = z.infer<typeof AccountingBatchStatusSchema>
export type AccountingExceptionType = z.infer<typeof AccountingExceptionTypeSchema>
export type JournalBatch = z.infer<typeof JournalBatchSchema>
export type JournalBatchLine = z.infer<typeof JournalBatchLineSchema>
export type JournalBatchDetail = z.infer<typeof JournalBatchDetailSchema>
