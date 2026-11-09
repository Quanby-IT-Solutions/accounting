import { z } from "zod"

const DateStringSchema = z.string().regex(/^\d{4}-\d{2}-\d{2}$/)
const DateTimeStringSchema = z.string()
const MoneyStringSchema = z.string().min(1)

export const financialStatementTypes = [
	"income_statement",
	"balance_sheet",
	"cash_flow",
	"retained_earnings",
] as const
export const FinancialStatementTypeSchema = z.enum(financialStatementTypes)

export const financialStatementStatuses = [
	"draft",
	"generated",
	"reviewed",
	"approved",
	"exported",
	"archived",
] as const
export const FinancialStatementStatusSchema = z.enum(financialStatementStatuses)

export const financialStatementExportFormats = ["csv", "xlsx", "pdf"] as const
export const FinancialStatementExportFormatSchema = z.enum(financialStatementExportFormats)

export const FinancialStatementLedgerDrillDownSchema = z.object({
	accountId: z.number().int().positive().nullable(),
	periodId: z.number().int().positive().nullable(),
})

export const FinancialStatementLineSchema = z.object({
	id: z.number().int().positive(),
	lineNo: z.number().int().positive(),
	section: z.string(),
	label: z.string(),
	accountId: z.number().int().positive().nullable(),
	accountCode: z.string().nullable(),
	classification: z.string().nullable(),
	normalBalance: z.enum(["debit", "credit"]).nullable(),
	amount: MoneyStringSchema,
	comparativeAmount: MoneyStringSchema,
	variance: MoneyStringSchema,
	isSubtotal: z.boolean(),
	isTotal: z.boolean(),
	ledgerDrillDown: FinancialStatementLedgerDrillDownSchema,
})

export const FinancialStatementAnnotationSchema = z.object({
	id: z.number().int().positive(),
	financialStatementRunId: z.number().int().positive(),
	userId: z.string().nullable(),
	authorName: z.string().nullable(),
	comment: z.string(),
	createdAt: DateTimeStringSchema,
	updatedAt: DateTimeStringSchema,
})

export const FinancialStatementRunSummarySchema = z.object({
	id: z.number().int().positive(),
	runNo: z.string(),
	companyId: z.string(),
	statementType: FinancialStatementTypeSchema,
	periodId: z.number().int().positive().nullable(),
	fiscalYear: z.string().nullable(),
	periodLabel: z.string().nullable(),
	periodStart: DateStringSchema,
	periodEnd: DateStringSchema,
	isComparative: z.boolean(),
	comparativePeriodId: z.number().int().positive().nullable(),
	comparativeFiscalYear: z.string().nullable(),
	comparativePeriodLabel: z.string().nullable(),
	status: FinancialStatementStatusSchema,
	trialBalanceRunId: z.number().int().positive().nullable(),
	trialBalanceVariance: MoneyStringSchema,
	isTrialBalanceBalanced: z.boolean(),
	netAmount: MoneyStringSchema,
	comparativeNetAmount: MoneyStringSchema,
	sourceEntryCount: z.number().int().nonnegative(),
	sourceLineCount: z.number().int().nonnegative(),
	outputPath: z.string().nullable(),
	exportFormat: FinancialStatementExportFormatSchema.nullable(),
	notes: z.string().nullable(),
	reopenReason: z.string().nullable(),
	amendReason: z.string().nullable(),
	generatedById: z.string().nullable(),
	generatedAt: DateTimeStringSchema,
	reviewedById: z.string().nullable(),
	reviewedAt: DateTimeStringSchema.nullable(),
	approvedById: z.string().nullable(),
	approvedAt: DateTimeStringSchema.nullable(),
	exportedById: z.string().nullable(),
	exportedAt: DateTimeStringSchema.nullable(),
	archivedById: z.string().nullable(),
	archivedAt: DateTimeStringSchema.nullable(),
})

export const FinancialStatementRunDetailSchema = FinancialStatementRunSummarySchema.extend({
	lines: z.array(FinancialStatementLineSchema),
	annotations: z.array(FinancialStatementAnnotationSchema),
})

export const ListFinancialStatementRunsSchema = z.object({
	companyId: z.string().optional(),
	statementType: FinancialStatementTypeSchema.optional(),
	periodId: z.number().int().positive().optional(),
	fiscalYear: z.string().optional(),
	status: FinancialStatementStatusSchema.optional(),
	search: z.string().optional(),
})

export const FinancialStatementRunIdSchema = z.object({
	id: z.number().int().positive(),
})

const ComparativePeriodRefine = (
	value: { periodId: number; comparativePeriodId?: number },
	ctx: z.RefinementCtx
) => {
	if (
		typeof value.comparativePeriodId === "number" &&
		value.comparativePeriodId === value.periodId
	) {
		ctx.addIssue({
			code: z.ZodIssueCode.custom,
			path: ["comparativePeriodId"],
			message: "Comparative period must be different from the reporting period.",
		})
	}
}

export const GenerateFinancialStatementRunSchema = z
	.object({
		statementType: FinancialStatementTypeSchema,
		periodId: z.number().int().positive(),
		comparativePeriodId: z.number().int().positive().optional(),
		companyId: z.string().optional(),
		generatedById: z.string().optional(),
	})
	.superRefine(ComparativePeriodRefine)

export const FinancialStatementPreviewLineSchema = z.object({
	lineNo: z.number().int().positive(),
	section: z.string(),
	label: z.string(),
	accountId: z.number().int().positive().nullable(),
	accountCode: z.string().nullable(),
	classification: z.string().nullable(),
	normalBalance: z.enum(["debit", "credit"]).nullable(),
	amount: MoneyStringSchema,
	comparativeAmount: MoneyStringSchema,
	variance: MoneyStringSchema,
	isSubtotal: z.boolean(),
	isTotal: z.boolean(),
})

export const FinancialStatementPreviewSchema = z.object({
	statementType: FinancialStatementTypeSchema,
	periodId: z.number().int().positive(),
	fiscalYear: z.string().nullable(),
	periodLabel: z.string().nullable(),
	periodStart: DateStringSchema,
	periodEnd: DateStringSchema,
	isComparative: z.boolean(),
	comparativePeriodId: z.number().int().positive().nullable(),
	comparativeFiscalYear: z.string().nullable(),
	comparativePeriodLabel: z.string().nullable(),
	trialBalanceVariance: MoneyStringSchema,
	isTrialBalanceBalanced: z.boolean(),
	netAmount: MoneyStringSchema,
	comparativeNetAmount: MoneyStringSchema,
	sourceEntryCount: z.number().int().nonnegative(),
	sourceLineCount: z.number().int().nonnegative(),
	lines: z.array(FinancialStatementPreviewLineSchema),
})

export const PreviewFinancialStatementRunSchema = GenerateFinancialStatementRunSchema

export const ReviewFinancialStatementRunSchema = z.object({
	id: z.number().int().positive(),
	reviewedById: z.string().optional(),
	annotation: z.string().optional(),
})

export const ApproveFinancialStatementRunSchema = z.object({
	id: z.number().int().positive(),
	approvedById: z.string().optional(),
	annotation: z.string().optional(),
})

export const ReopenFinancialStatementRunSchema = z.object({
	id: z.number().int().positive(),
	reason: z.string().min(1),
	mode: z.enum(["reopen", "amend"]).default("reopen"),
	userId: z.string().optional(),
})

export const ArchiveFinancialStatementRunSchema = z.object({
	id: z.number().int().positive(),
	userId: z.string().optional(),
})

export const CreateFinancialStatementAnnotationSchema = z.object({
	id: z.number().int().positive(),
	userId: z.string().optional(),
	comment: z.string().min(1),
})

export const PreviewFinancialStatementDocumentSchema = GenerateFinancialStatementRunSchema.extend({
	format: z.enum(["pdf", "xlsx"]),
})

export const FinancialStatementDocumentArtifactSchema = z.object({
	fileName: z.string(),
	mimeType: z.string(),
	encoding: z.enum(["utf8", "base64"]),
	content: z.string(),
	rowCount: z.number().int().nonnegative(),
	generatedAt: DateTimeStringSchema,
	format: z.enum(["pdf", "xlsx"]),
	statementType: FinancialStatementTypeSchema,
	periodLabel: z.string().nullable(),
	comparativePeriodLabel: z.string().nullable(),
	isComparative: z.boolean(),
	netAmount: MoneyStringSchema,
	isTrialBalanceBalanced: z.boolean(),
	trialBalanceVariance: MoneyStringSchema,
	sourceEntryCount: z.number().int().nonnegative(),
	sourceLineCount: z.number().int().nonnegative(),
})

export const ExportFinancialStatementRunSchema = z.object({
	id: z.number().int().positive(),
	format: FinancialStatementExportFormatSchema,
	exportedById: z.string().optional(),
})

export const FinancialStatementExportSchema = z.object({
	fileName: z.string(),
	mimeType: z.string(),
	encoding: z.enum(["utf8", "base64"]),
	content: z.string(),
	rowCount: z.number().int().nonnegative(),
	generatedAt: DateTimeStringSchema,
	run: FinancialStatementRunSummarySchema,
})

export type FinancialStatementType = z.infer<typeof FinancialStatementTypeSchema>
export type FinancialStatementStatus = z.infer<typeof FinancialStatementStatusSchema>
export type FinancialStatementExportFormat = z.infer<typeof FinancialStatementExportFormatSchema>
export type FinancialStatementRunSummary = z.infer<typeof FinancialStatementRunSummarySchema>
export type FinancialStatementRunDetail = z.infer<typeof FinancialStatementRunDetailSchema>
export type FinancialStatementLine = z.infer<typeof FinancialStatementLineSchema>
export type FinancialStatementAnnotation = z.infer<typeof FinancialStatementAnnotationSchema>
export type FinancialStatementExport = z.infer<typeof FinancialStatementExportSchema>
export type FinancialStatementPreview = z.infer<typeof FinancialStatementPreviewSchema>
export type FinancialStatementPreviewLine = z.infer<typeof FinancialStatementPreviewLineSchema>
export type PreviewFinancialStatementDocument = z.infer<
	typeof PreviewFinancialStatementDocumentSchema
>
export type FinancialStatementDocumentArtifact = z.infer<
	typeof FinancialStatementDocumentArtifactSchema
>
