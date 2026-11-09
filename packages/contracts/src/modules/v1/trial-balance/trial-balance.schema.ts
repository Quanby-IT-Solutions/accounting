import { z } from "zod"

const DateStringSchema = z.string().regex(/^\d{4}-\d{2}-\d{2}$/)
const DateTimeStringSchema = z.string()
const MoneyStringSchema = z.string().min(1)

export const trialBalanceStatuses = ["generated", "variance", "reviewed", "final"] as const
export const TrialBalanceStatusSchema = z.enum(trialBalanceStatuses)

export const trialBalanceModes = ["draft", "official"] as const
export const TrialBalanceModeSchema = z.enum(trialBalanceModes)

export const trialBalanceExportFormats = ["csv", "pdf"] as const
export const TrialBalanceExportFormatSchema = z.enum(trialBalanceExportFormats)

export const TrialBalanceLedgerDrillDownSchema = z.object({
	accountId: z.number().int().positive().nullable(),
	periodId: z.number().int().positive().nullable(),
})

export const TrialBalanceLineSchema = z.object({
	id: z.number().int().positive(),
	lineNo: z.number().int().positive(),
	accountId: z.number().int().positive().nullable(),
	accountCode: z.string(),
	accountName: z.string(),
	classification: z.string().nullable(),
	normalBalance: z.enum(["debit", "credit"]).nullable(),
	beginningBalance: MoneyStringSchema,
	beginningBalanceSide: z.enum(["debit", "credit", "zero"]),
	periodDebit: MoneyStringSchema,
	periodCredit: MoneyStringSchema,
	endingDebit: MoneyStringSchema,
	endingCredit: MoneyStringSchema,
	variance: MoneyStringSchema,
	ledgerDrillDown: TrialBalanceLedgerDrillDownSchema,
})

export const TrialBalanceAnnotationSchema = z.object({
	id: z.number().int().positive(),
	trialBalanceRunId: z.number().int().positive(),
	userId: z.string().nullable(),
	authorName: z.string().nullable(),
	comment: z.string(),
	createdAt: DateTimeStringSchema,
	updatedAt: DateTimeStringSchema,
})

export const TrialBalanceRunSummarySchema = z.object({
	id: z.number().int().positive(),
	runNo: z.string(),
	companyId: z.string(),
	periodId: z.number().int().positive().nullable(),
	fiscalYear: z.string().nullable(),
	periodLabel: z.string().nullable(),
	periodStart: DateStringSchema,
	periodEnd: DateStringSchema,
	status: TrialBalanceStatusSchema,
	mode: TrialBalanceModeSchema,
	totalDebit: MoneyStringSchema,
	totalCredit: MoneyStringSchema,
	variance: MoneyStringSchema,
	isBalanced: z.boolean(),
	sourceEntryCount: z.number().int().nonnegative(),
	sourceLineCount: z.number().int().nonnegative(),
	generatedById: z.string().nullable(),
	generatedAt: DateTimeStringSchema,
	reviewedById: z.string().nullable(),
	reviewedAt: DateTimeStringSchema.nullable(),
	exportedById: z.string().nullable(),
	exportedAt: DateTimeStringSchema.nullable(),
	exportFormat: TrialBalanceExportFormatSchema.nullable(),
	finalizedById: z.string().nullable(),
	finalizedAt: DateTimeStringSchema.nullable(),
	outputPath: z.string().nullable(),
	notes: z.string().nullable(),
})

export const TrialBalanceRunDetailSchema = TrialBalanceRunSummarySchema.extend({
	lines: z.array(TrialBalanceLineSchema),
	annotations: z.array(TrialBalanceAnnotationSchema),
})

export const ListTrialBalanceRunsSchema = z.object({
	companyId: z.string().optional(),
	periodId: z.number().int().positive().optional(),
	fiscalYear: z.string().optional(),
	status: TrialBalanceStatusSchema.optional(),
	search: z.string().optional(),
})

export const TrialBalanceRunIdSchema = z.object({
	id: z.number().int().positive(),
})

export const GenerateTrialBalanceRunSchema = z.object({
	periodId: z.number().int().positive(),
	mode: TrialBalanceModeSchema.default("draft"),
	companyId: z.string().optional(),
	generatedById: z.string().optional(),
})

export const ReviewTrialBalanceRunSchema = z.object({
	id: z.number().int().positive(),
	reviewedById: z.string().optional(),
	annotation: z.string().optional(),
})

export const CreateTrialBalanceAnnotationSchema = z.object({
	id: z.number().int().positive(),
	userId: z.string().optional(),
	comment: z.string().min(1),
})

export const ExportTrialBalanceRunSchema = z.object({
	id: z.number().int().positive(),
	format: TrialBalanceExportFormatSchema,
	final: z.boolean().optional(),
	exportedById: z.string().optional(),
})

export const TrialBalanceExportSchema = z.object({
	fileName: z.string(),
	mimeType: z.string(),
	encoding: z.enum(["utf8", "base64"]),
	content: z.string(),
	rowCount: z.number().int().nonnegative(),
	generatedAt: DateTimeStringSchema,
	run: TrialBalanceRunSummarySchema,
})

export type TrialBalanceStatus = z.infer<typeof TrialBalanceStatusSchema>
export type TrialBalanceMode = z.infer<typeof TrialBalanceModeSchema>
export type TrialBalanceExportFormat = z.infer<typeof TrialBalanceExportFormatSchema>
export type TrialBalanceRunSummary = z.infer<typeof TrialBalanceRunSummarySchema>
export type TrialBalanceRunDetail = z.infer<typeof TrialBalanceRunDetailSchema>
export type TrialBalanceLine = z.infer<typeof TrialBalanceLineSchema>
export type TrialBalanceAnnotation = z.infer<typeof TrialBalanceAnnotationSchema>
export type TrialBalanceExport = z.infer<typeof TrialBalanceExportSchema>

export const SupportingScheduleInputSchema = z.object({
	runId: z.number().int().positive(),
	lineId: z.number().int().positive(),
})
const SupportingInvoiceLinkSchema = z.object({
	kind: z.enum(["sales", "purchase"]),
	id: z.number().int().positive(),
	invoiceNo: z.string(),
	bookSourceId: z.number().int().positive().nullable(),
})
export const SupportingScheduleSchema = z.object({
	runId: z.number().int(),
	lineId: z.number().int(),
	accountCode: z.string(),
	accountName: z.string(),
	periodStart: DateStringSchema,
	periodEnd: DateStringSchema,
	basis: z.enum(["debit", "credit"]),
	status: z.enum(["reconciled", "mismatch", "unsupported", "no-source-data", "stale"]),
	controlBalance: MoneyStringSchema,
	ledgerBalance: MoneyStringSchema,
	scheduleTotal: MoneyStringSchema.nullable(),
	difference: MoneyStringSchema.nullable(),
	issues: z.array(z.string()),
	parties: z.array(
		z.object({
			key: z.string(),
			name: z.string(),
			opening: MoneyStringSchema,
			movement: MoneyStringSchema,
			closing: MoneyStringSchema,
		})
	),
	invoices: z.array(
		z.object({
			invoice: SupportingInvoiceLinkSchema,
			partyKey: z.string(),
			partyName: z.string(),
			opening: MoneyStringSchema,
			movement: MoneyStringSchema,
			closing: MoneyStringSchema,
		})
	),
	entries: z.array(
		z.object({
			lineId: z.number().int(),
			entryId: z.number().int(),
			date: DateStringSchema,
			referenceNo: z.string(),
			description: z.string(),
			debit: MoneyStringSchema,
			credit: MoneyStringSchema,
			invoice: SupportingInvoiceLinkSchema.nullable(),
			sourceSupported: z.boolean(),
		})
	),
})
