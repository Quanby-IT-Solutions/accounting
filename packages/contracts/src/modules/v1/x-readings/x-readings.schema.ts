import { z } from "zod"

const DateTimeStringSchema = z.string()
const MoneyStringSchema = z.string()

export const xReadingStatuses = ["generated", "reviewed"] as const
export const XReadingStatusSchema = z.enum(xReadingStatuses)

export const TenderBreakdownEntrySchema = z.object({
	method: z.string(),
	amount: MoneyStringSchema,
})
export const AdjustmentReadingDocumentRefSchema = z.object({
	documentNo: z.string(),
	originalDocumentNo: z.string(),
	documentType: z.string(),
})

export const XReadingSchema = z.object({
	id: z.number().int().positive(),
	reportNo: z.string(),
	shiftId: z.number().int().positive(),
	shiftNo: z.string(),
	terminalId: z.number().int().positive(),
	terminalCode: z.string(),
	machineIdentificationNo: z.string(),
	branchId: z.number().int().positive(),
	branchName: z.string(),
	cashierId: z.string().nullable(),
	cashierName: z.string().nullable(),
	businessDate: DateTimeStringSchema,
	periodStart: DateTimeStringSchema.nullable(),
	periodEnd: DateTimeStringSchema.nullable(),
	generatedById: z.string().nullable(),
	generatedAt: DateTimeStringSchema,
	fromReceiptNo: z.string().nullable(),
	toReceiptNo: z.string().nullable(),
	transactionCount: z.number().int(),
	grossSales: MoneyStringSchema,
	discounts: MoneyStringSchema,
	voids: MoneyStringSchema,
	refunds: MoneyStringSchema,
	returns: MoneyStringSchema,
	outputVat: MoneyStringSchema,
	vatableSales: MoneyStringSchema,
	vatExemptSales: MoneyStringSchema,
	zeroRatedSales: MoneyStringSchema,
	netSales: MoneyStringSchema,
	tenderBreakdown: z.array(TenderBreakdownEntrySchema),
	adjustmentDocuments: z.array(AdjustmentReadingDocumentRefSchema),
	openingCash: MoneyStringSchema,
	expectedCash: MoneyStringSchema,
	declaredCash: MoneyStringSchema,
	cashVariance: MoneyStringSchema,
	cashierAccountability: MoneyStringSchema,
	varianceNotes: z.string().nullable(),
	annotations: z.string().nullable(),
	status: XReadingStatusSchema,
	reviewedById: z.string().nullable(),
	reviewedAt: DateTimeStringSchema.nullable(),
	printedAt: DateTimeStringSchema.nullable(),
	exportedAt: DateTimeStringSchema.nullable(),
})

export const ReadingAutomationHealthSchema = z.object({
	job: z.literal("x_refresh"),
	label: z.string(),
	cadence: z.string(),
	status: z.enum(["waiting", "healthy", "degraded"]),
	lastStartedAt: z.string().nullable(),
	lastFinishedAt: z.string().nullable(),
	terminalCount: z.number().int().nonnegative(),
	affectedCount: z.number().int().nonnegative(),
	failureCount: z.number().int().nonnegative(),
	errorMessage: z.string().nullable(),
})

export const ListXReadingsSchema = z.object({
	search: z.string().optional(),
	status: XReadingStatusSchema.optional(),
	terminalId: z.number().int().positive().optional(),
	branchId: z.number().int().positive().optional(),
	shiftId: z.number().int().positive().optional(),
	businessDateFrom: z.string().optional(),
	businessDateTo: z.string().optional(),
})

export const XReadingIdSchema = z.object({
	id: z.number().int().positive(),
})

export const GenerateXReadingSchema = z.object({
	terminalId: z.number().int().positive(),
	shiftId: z.number().int().positive().optional(),
	businessDate: z.string().optional(),
	periodStart: z.string().optional(),
	periodEnd: z.string().optional(),
	declaredCash: z.number().min(0).optional(),
	varianceNotes: z.string().optional(),
	generatedById: z.string().optional(),
})

export const ReviewXReadingSchema = z.object({
	id: z.number().int().positive(),
	reviewedById: z.string().optional(),
	annotations: z.string().optional(),
})

export const UpdateXReadingSchema = z.object({
	id: z.number().int().positive(),
	annotations: z.string().optional(),
	varianceNotes: z.string().optional(),
	actorById: z.string().optional(),
})

export const PrintXReadingSchema = z.object({
	id: z.number().int().positive(),
	actorById: z.string().optional(),
})

export const ExportXReadingSchema = z.object({
	id: z.number().int().positive(),
	actorById: z.string().optional(),
})

const BusinessDateSchema = z.string().regex(/^\d{4}-\d{2}-\d{2}$/)

function blankToUndefined(value: unknown) {
	if (typeof value !== "string") return value
	const trimmed = value.trim()
	return trimmed === "" ? undefined : trimmed
}

/** Accept the journal date names and ignore empty optional query params. */
export const SalesSummaryQuerySchema = z.preprocess(
	value => {
		const record =
			value && typeof value === "object" && !Array.isArray(value)
				? (value as Record<string, unknown>)
				: {}
		const from = blankToUndefined(record.from ?? record.dateFrom ?? record.businessDate)
		const to = blankToUndefined(record.to ?? record.dateTo ?? record.businessDate ?? from)
		return { from, to }
	},
	z.object({ from: BusinessDateSchema, to: BusinessDateSchema })
)

export const SalesSummaryReadingSchema = z.object({
	periodStart: BusinessDateSchema,
	periodEnd: BusinessDateSchema,
	beginningSiNo: z.string().nullable(),
	endingSiNo: z.string().nullable(),
	grossSales: z.string(),
	vatableSales: z.string(),
	outputVat: z.string(),
	vatExemptSales: z.string(),
	zeroRatedSales: z.string(),
	seniorCitizenDiscount: z.string(),
	pwdDiscount: z.string(),
	naacDiscount: z.string(),
	soloParentDiscount: z.string(),
	movDiscount: z.string(),
	returns: z.string(),
	voids: z.string(),
	refunds: z.string(),
	netSales: z.string(),
	accumulatedGrandTotal: z.string(),
	transactionCount: z.number().int().nonnegative(),
	companyName: z.string(),
	latestBusinessDate: BusinessDateSchema.nullable(),
})

export const SalesSummaryPdfSchema = z.object({
	fileName: z.string(),
	contentBase64: z.string(),
})

export type XReading = z.infer<typeof XReadingSchema>
export type SalesSummaryReading = z.infer<typeof SalesSummaryReadingSchema>
