import { z } from "zod"

import { AfReviewSchema } from "../../../bir-1604f.js"

const DateSchema = z
	.string()
	.regex(/^\d{4}-\d{2}-\d{2}$/)
	.refine(value => {
		const date = new Date(`${value}T00:00:00.000Z`)
		return (
			Number(value.slice(0, 4)) >= 1900 &&
			!Number.isNaN(date.getTime()) &&
			date.toISOString().slice(0, 10) === value
		)
	}, "Enter a valid calendar date.")
const FilingYearSchema = z.number().int().min(1900).max(9999)
const DateTimeSchema = z.string()
const JsonObjectSchema = z.record(z.string(), z.unknown())

export const BirRecordStatusSchema = z.enum([
	"draft",
	"generated",
	"reviewed",
	"finalized",
	"submitted",
	"voided",
])
export const AutomatedBirReturnTypeSchema = z.enum(["2550Q", "2551Q"])
export const StatutorySalesReportTypeSchema = z.enum([
	"bir_sales_summary",
	"senior_citizen_sales",
	"pwd_sales",
	"national_athlete_coach_sales",
	"solo_parent_sales",
	"void_transactions",
	"refund_transactions",
	"sales_returns",
	"discount_summary",
	"vat_output_sales_summary",
])
export const SupportedBirReportTypeSchema = z.union([
	AutomatedBirReturnTypeSchema,
	StatutorySalesReportTypeSchema,
])
export const BirTaxTreatmentSchema = z.enum(["vatable", "tax_exempt", "zero_rated"])
export const BirSalesStatusSchema = z.enum([
	"posted",
	"paid",
	"partially_paid",
	"voided",
	"refunded",
])
export const BirBeneficiaryCategorySchema = z.enum([
	"senior_citizen",
	"pwd",
	"national_athlete_coach",
	"solo_parent",
])

export const BirReportLineSchema = z.object({
	id: z.number().int().positive(),
	lineNo: z.number().int().positive(),
	sourceBookRecordId: z.number().int().positive().nullable(),
	category: z.string(),
	amount: z.string(),
	snapshot: JsonObjectSchema,
	createdAt: DateTimeSchema,
})

export const BirReportRunSchema = z.object({
	id: z.number().int().positive(),
	companyId: z.string(),
	branchId: z.number().int().positive().nullable(),
	reportType: z.string(),
	periodStart: DateSchema,
	periodEnd: DateSchema,
	status: BirRecordStatusSchema,
	filters: JsonObjectSchema,
	summary: JsonObjectSchema,
	sourceHash: z.string().nullable(),
	outputPath: z.string().nullable(),
	generatedById: z.string().nullable(),
	generatedAt: DateTimeSchema,
})

export const BirReportRunDetailSchema = BirReportRunSchema.extend({
	lines: z.array(BirReportLineSchema),
})

export const ListBirReportsSchema = z.object({
	reportType: SupportedBirReportTypeSchema.optional(),
	status: BirRecordStatusSchema.optional(),
	periodStart: DateSchema.optional(),
	periodEnd: DateSchema.optional(),
})

export const GenerateBirReportSchema = z.object({
	reportType: SupportedBirReportTypeSchema,
	periodStart: DateSchema,
	periodEnd: DateSchema,
	branchId: z.number().int().positive().optional(),
	terminalId: z.number().int().positive().optional(),
	taxTreatment: BirTaxTreatmentSchema.optional(),
	salesStatus: BirSalesStatusSchema.optional(),
	beneficiaryCategory: BirBeneficiaryCategorySchema.optional(),
})

export const PreviewBir2550QSchema = z.object({
	periodStart: DateSchema,
	periodEnd: DateSchema,
	branchId: z.number().int().positive().optional(),
})

export const Bir2550QPreviewSchema = z.object({
	periodStart: DateSchema,
	periodEnd: DateSchema,
	sourceCount: z.number().int().nonnegative(),
	summary: z.object({
		vatableSales: z.string(),
		exemptSales: z.string(),
		zeroRatedSales: z.string(),
		outputVat: z.string(),
		vatablePurchases: z.string(),
		exemptPurchases: z.string(),
		zeroRatedPurchases: z.string(),
		inputVat: z.string(),
		vatAdjustments: z.string(),
		vatPayable: z.string(),
	}),
})

export const BirReportIdSchema = z.object({ id: z.coerce.number().int().positive() })
export const SetBirReportStatusSchema = z.object({
	id: z.number().int().positive(),
	status: z.enum(["reviewed", "finalized", "submitted", "voided"]),
})

export const ExportBirReportSchema = z.object({
	id: z.number().int().positive(),
	format: z.enum(["csv", "json"]),
})
export const RecordBirReportOutputSchema = z.object({
	id: z.number().int().positive(),
	kind: z.enum(["print", "pdf"]),
})

export const BirFormRecordSchema = z.object({
	id: z.number().int().positive(),
	companyId: z.string(),
	branchId: z.number().int().positive().nullable(),
	reportRunId: z.number().int().positive().nullable(),
	formType: z.string(),
	formVersion: z.string(),
	formNumber: z.string(),
	filingYear: FilingYearSchema,
	periodStart: DateSchema.nullable(),
	periodEnd: DateSchema.nullable(),
	taxpayerTin: z.string().nullable(),
	taxpayerName: z.string().nullable(),
	status: BirRecordStatusSchema,
	formData: JsonObjectSchema,
	templatePath: z.string(),
	outputPath: z.string().nullable(),
	createdById: z.string().nullable(),
	updatedById: z.string().nullable(),
	filedAt: DateTimeSchema.nullable(),
	createdAt: DateTimeSchema,
	updatedAt: DateTimeSchema,
})

export const ListBirFormsSchema = z.object({
	formType: z.string().optional(),
	filingYear: FilingYearSchema.optional(),
	status: BirRecordStatusSchema.optional(),
})

export const SaveBirFormSchema = z.object({
	id: z.number().int().positive().optional(),
	reportRunId: z.number().int().positive().optional(),
	branchId: z.number().int().positive().optional(),
	formType: z.string().min(1),
	formVersion: z.string().min(1).default("current"),
	formNumber: z.string().optional(),
	filingYear: FilingYearSchema,
	periodStart: DateSchema.optional(),
	periodEnd: DateSchema.optional(),
	status: BirRecordStatusSchema.default("draft"),
	formData: JsonObjectSchema,
	templatePath: z.string().min(1),
	outputPath: z.string().optional(),
})

export const BirFormIdSchema = z.object({ id: z.coerce.number().int().positive() })
export const SetBirFormStatusSchema = z.object({
	id: z.number().int().positive(),
	expectedUpdatedAt: z.string().datetime().optional(),
	status: BirRecordStatusSchema,
	annualFilingEvidence: z
		.object({
			validationReference: z.string().trim().min(1).max(500),
			filingAcknowledgement: z.string().trim().min(1).max(500),
		})
		.optional(),
})
export const ExportBirFormSchema = z.object({
	id: z.number().int().positive(),
	expectedUpdatedAt: z.string().datetime().optional(),
	format: z.literal("json"),
})

export const BirComplianceExportSchema = z.object({
	fileName: z.string(),
	mimeType: z.string(),
	encoding: z.literal("utf8"),
	content: z.string(),
	generatedAt: DateTimeSchema,
})
export const PrefillBirFormSchema = z.object({
	autoFillPreview: z.boolean().optional(),
	afReview: AfReviewSchema.optional(),
	fwtCategory: z.enum(["WB", "WF"]).optional(),
	originalFormId: z.number().int().positive().optional(),
	completenessConfirmed: z.boolean().optional(),
	formType: z.string().min(1),
	periodStart: DateSchema,
	periodEnd: DateSchema,
	branchId: z.number().int().positive().optional(),
	reportRunId: z.number().int().positive().optional(),
})
export const Bir1701SourceCheckSchema = z.object({
	source: z.string(),
	label: z.string(),
	status: z.enum(["available", "missing", "review_required", "unsupported"]),
	recordCount: z.number().int().nonnegative().optional(),
	reason: z.string(),
})
export const Bir1701SourceReviewSchema = z.object({
	kind: z.literal("posted_annual_ledger"),
	companyId: z.string(),
	filingYear: FilingYearSchema,
	periodStart: DateSchema,
	periodEnd: DateSchema,
	generatedAt: DateTimeSchema,
	status: z.enum(["available", "empty", "blocked"]),
	entryCount: z.number().int().nonnegative(),
	lineCount: z.number().int().nonnegative(),
	sourceHash: z.string(),
	accountTotals: z.array(
		z.object({
			accountCode: z.string(),
			accountName: z.string(),
			accountType: z.string(),
			debit: z.string(),
			credit: z.string(),
		})
	),
	bookRevenue: z.string(),
	bookContraRevenue: z.string(),
	bookExpenses: z.string(),
	bookNetIncome: z.string(),
	unresolvedFields: z.array(z.object({ field: z.string(), reason: z.string() })),
	warnings: z.array(z.string()),
	sourceChecks: z.array(Bir1701SourceCheckSchema).optional(),
})
export type Bir1701SourceReview = z.infer<typeof Bir1701SourceReviewSchema>
export const BirFormPrefillSchema = z.object({
	supported: z.boolean(),
	reason: z.string().nullable(),
	reportRun: BirReportRunSchema.nullable(),
	formData: JsonObjectSchema,
	sourceReview: Bir1701SourceReviewSchema.optional(),
})

// -----------------------------------------------------------------------------
// Input Schemas
// -----------------------------------------------------------------------------

export const ewtFormTypeSchema = z.enum(["0619E", "1601EQ", "1604E"])

export const ewtPreviewInputSchema = z.object({
	formType: z.literal("0619E"),
	taxableYear: z.number().int().min(2000).max(9999),
	taxablePeriod: z.string().regex(/^(0[1-9]|1[0-2])$/, {
		message: "Invalid monthly taxable period. Expected 01-12.",
	}),
	// Set only when the BIR has issued a finding of willful neglect or fraud for
	// this return (transcribed from the assessment/letter). Drives the 50%
	// surcharge rate. Defaults to false so existing callers are unaffected.
	willfulNeglectOrFraud: z.boolean().default(false),
	// Optional intended filing/payment date (YYYY-MM-DD). When provided it
	// replaces "today" as the "as of" date for lateness and interest; when
	// omitted the preview falls back to the current date. Only drives the
	// penalty calculation — never overrides the statutory deadline.
	dueDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
})

export type EwtPreviewInput0619E = z.infer<typeof ewtPreviewInputSchema>

export const ewtPreviewInput1601EQSchema = z.object({
	formType: z.literal("1601EQ"),
	taxableYear: z.number().int().min(2000).max(9999),
	taxablePeriod: z.string().regex(/^Q[1-4]$/, {
		message: "Invalid quarterly taxable period. Expected Q1-Q4.",
	}),
	willfulNeglectOrFraud: z.boolean().default(false),
	dueDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
})

export type EwtPreviewInput1601EQ = z.infer<typeof ewtPreviewInput1601EQSchema>

export const ewtPreviewInput1604ESchema = z.object({
	formType: z.literal("1604E"),
	taxableYear: z.number().int().min(2000).max(9999),
	taxablePeriod: z.literal("ANNUAL"),
})

export type EwtPreviewInput1604E = z.infer<typeof ewtPreviewInput1604ESchema>

// -----------------------------------------------------------------------------
// Output / Response Schemas
// -----------------------------------------------------------------------------

export const ewtDetailSchema = z.object({
	invoiceId: z.number(),
	supplierId: z.number().nullable(),
	invoiceNo: z.string(),
	invoiceDate: z.string(), // YYYY-MM-DD
	atc: z.string(),
	atcDescription: z.string().nullable(),
	incomeAmount: z.number(),
	taxRate: z.number(),
	taxWithheld: z.number(),
})

export const atcBreakdownSchema = z.object({
	atc: z.string(),
	description: z.string().nullable(),
	taxRate: z.number(),
	incomeAmount: z.number(),
	taxWithheld: z.number(),
	invoiceCount: z.number(),
})

export const ewtSummarySchema = z.object({
	totalInvoices: z.number(),
	totalIncome: z.number(),
	totalTaxWithheld: z.number(),
	atcBreakdown: z.array(atcBreakdownSchema),
	line14_totalTaxWithheld: z.number(),
	line15_taxPaidPreviously: z.number(),
	line16_netTaxDue: z.number(),
})

// The 3rd month of a quarter has no monthly 0619-E form, so the quarterly
// preview computes it the same way a monthly preview does. It is persisted with
// the saved 1601-EQ form for the annual 1604-E to consume later.
export const ewtThirdMonthSchema = z.object({
	periodStart: z.date(),
	periodEnd: z.date(),
	totalInvoices: z.number(),
	totalIncome: z.number(),
	totalTaxWithheld: z.number(),
	atcBreakdown: z.array(atcBreakdownSchema),
	details: z.array(ewtDetailSchema),
})

export type EwtThirdMonth = z.infer<typeof ewtThirdMonthSchema>

export const previousFilingSchema = z.object({
	formId: z.number().int().positive(),
	taxPaidPreviously: z.number(),
})

export const ewtPreviewResponse0619ESchema = z.object({
	formType: z.literal("0619E"),
	taxableYear: z.number(),
	taxablePeriod: z.string(),
	periodStart: z.date(),
	periodEnd: z.date(),
	// Statutory filing deadline for this month (adjusted for weekends/holidays/extensions).
	// The due-date field on the form is derived from this; lateness is judged against today.
	// Null for a quarter-closing month, which is filed on the quarterly 1601-EQ instead.
	statutoryDueDate: z.string().nullable(),
	isAmended: z.boolean(),
	previousFiling: previousFilingSchema.nullable(),
	details: z.array(ewtDetailSchema),
	summary: ewtSummarySchema,
	filledLate: z.boolean(),
	compromise: z.number().nullable(),
	surcharge: z.number().nullable(),
	interest: z.number().nullable(),
	totalPenalties: z.number().nullable(),
	warnings: z.array(
		z.object({
			invoiceId: z.number(),
			invoiceNo: z.string(),
			atc: z.string().nullable(),
			reason: z.string(),
		})
	),
})

export type EwtPreviewResponse0619E = z.infer<typeof ewtPreviewResponse0619ESchema>

export const ewtPreviewResponse1601EQSchema = z.object({
	formType: z.literal("1601EQ"),
	taxableYear: z.number(),
	taxablePeriod: z.string(),
	periodStart: z.date(),
	periodEnd: z.date(),
	// Statutory filing deadline for this quarter (adjusted for weekends/holidays/extensions).
	// The due-date field on the form is derived from this; lateness is judged against today.
	statutoryDueDate: z.string().nullable(),
	isAmended: z.boolean(),
	previousFiling: previousFilingSchema.nullable(),
	details: z.array(ewtDetailSchema),
	summary: ewtSummarySchema,
	filledLate: z.boolean(),
	compromise: z.number().nullable(),
	surcharge: z.number().nullable(),
	interest: z.number().nullable(),
	totalPenalties: z.number().nullable(),
	firstMonthRemittance: z.number(),
	secondMonthRemittance: z.number(),
	previouslyFiledRemittance: z.number(),
	// Derived state for the quarterly notice: a credited month whose 0619-E is
	// gone, and whether the recomputed lines differ from the filed return.
	amendment: z
		.object({
			blockedMonths: z.array(z.number()),
			changed: z.boolean(),
			baselineFormId: z.number().nullable(),
		})
		.optional(),
	thirdMonth: ewtThirdMonthSchema,
	missingMonthlyMonths: z.array(z.number()),
	warnings: z.array(
		z.object({
			invoiceId: z.number(),
			invoiceNo: z.string(),
			atc: z.string().nullable(),
			reason: z.string(),
		})
	),
})

export type EwtPreviewResponse1601EQ = z.infer<typeof ewtPreviewResponse1601EQSchema>

export const ewtQuarterlyRemittanceSchema = z.object({
	quarter: z.number().int().min(1).max(4),
	hasRecord: z.boolean(),
	firstMonthRemittance: z.number(),
	secondMonthRemittance: z.number(),
	previouslyFiledRemittance: z.number(),
	previousQuarterOverRemittance: z.number(),
	otherPayments: z.number(),
	totalRemittances: z.number(),
	penalties: z.number(),
	thirdMonth: ewtThirdMonthSchema.nullable(),
})

export const ewtPreviewResponse1604ESchema = z.object({
	formType: z.literal("1604E"),
	taxableYear: z.number(),
	taxablePeriod: z.string(),
	periodStart: z.date(),
	periodEnd: z.date(),
	quarterlyRemittances: z.array(ewtQuarterlyRemittanceSchema),
	missingQuarters: z.array(z.number()),
	details: z.array(ewtDetailSchema),
	summary: ewtSummarySchema,
	warnings: z.array(
		z.object({
			invoiceId: z.number(),
			invoiceNo: z.string(),
			atc: z.string().nullable(),
			reason: z.string(),
		})
	),
})

export type EwtPreviewResponse1604E = z.infer<typeof ewtPreviewResponse1604ESchema>

export type SupportedBirReportType = z.infer<typeof SupportedBirReportTypeSchema>
