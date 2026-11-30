import { z } from "zod"

const DateTimeStringSchema = z.string()
const MoneyStringSchema = z.string()

export const zReadingStatuses = ["closed", "reviewed", "filed", "voided"] as const
export const ZReadingStatusSchema = z.enum(zReadingStatuses)

export const TenderBreakdownEntrySchema = z.object({
	method: z.string(),
	amount: MoneyStringSchema,
})
export const AdjustmentReadingDocumentRefSchema = z.object({
	documentNo: z.string(),
	originalDocumentNo: z.string(),
	documentType: z.string(),
})

export const ZReadingSchema = z.object({
	id: z.number().int().positive(),
	reportNo: z.string(),
	terminalId: z.number().int().positive(),
	terminalCode: z.string(),
	machineIdentificationNo: z.string(),
	branchId: z.number().int().positive(),
	branchName: z.string(),
	businessDate: DateTimeStringSchema,
	periodStart: DateTimeStringSchema.nullable(),
	periodEnd: DateTimeStringSchema.nullable(),
	generatedById: z.string().nullable(),
	generatedAt: DateTimeStringSchema,
	fromReceiptNo: z.string().nullable(),
	toReceiptNo: z.string().nullable(),
	resetCounter: z.number().int(),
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
	closingCash: MoneyStringSchema,
	varianceNotes: z.string().nullable(),
	notes: z.string().nullable(),
	lockedTransactionCount: z.number().int(),
	status: ZReadingStatusSchema,
	reviewedById: z.string().nullable(),
	reviewedAt: DateTimeStringSchema.nullable(),
	filedAt: DateTimeStringSchema.nullable(),
	printedAt: DateTimeStringSchema.nullable(),
	exportedAt: DateTimeStringSchema.nullable(),
})

export const ReadingAutomationHealthSchema = z.object({
	job: z.literal("z_close"),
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

export const ListZReadingsSchema = z.object({
	search: z.string().optional(),
	status: ZReadingStatusSchema.optional(),
	terminalId: z.number().int().positive().optional(),
	branchId: z.number().int().positive().optional(),
	businessDateFrom: z.string().optional(),
	businessDateTo: z.string().optional(),
})

export const ZReadingIdSchema = z.object({
	id: z.number().int().positive(),
})

export const CloseZReadingSchema = z.object({
	terminalId: z.number().int().positive(),
	businessDate: z.string().optional(),
	declaredCash: z.number().min(0).optional(),
	varianceNotes: z.string().optional(),
	notes: z.string().optional(),
	generatedById: z.string().optional(),
})

export const ReviewZReadingSchema = z.object({
	id: z.number().int().positive(),
	reviewedById: z.string().optional(),
	notes: z.string().optional(),
})

export const FileZReadingSchema = z.object({
	id: z.number().int().positive(),
	actorById: z.string().optional(),
})

export const UpdateZReadingSchema = z.object({
	id: z.number().int().positive(),
	varianceNotes: z.string().optional(),
	notes: z.string().optional(),
	actorById: z.string().optional(),
})

export const PrintZReadingSchema = z.object({
	id: z.number().int().positive(),
	actorById: z.string().optional(),
})

export const ExportZReadingSchema = z.object({
	id: z.number().int().positive(),
	actorById: z.string().optional(),
})

export const CorrectZReadingSchema = z.object({
	id: z.number().int().positive(),
	approvedByProductOwner: z.boolean().optional(),
	reason: z.string().optional(),
	actorById: z.string().optional(),
})

function blankToUndefined(value: unknown) {
	if (typeof value !== "string") return value
	const trimmed = value.trim()
	return trimmed === "" ? undefined : trimmed
}

export const ZReadingSummaryQuerySchema = z.preprocess(
	value => {
		const record =
			value && typeof value === "object" && !Array.isArray(value)
				? (value as Record<string, unknown>)
				: {}
		return {
			businessDate: blankToUndefined(
				record.businessDate ?? record.date ?? record.dateFrom ?? record.from
			),
		}
	},
	z.object({ businessDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/) })
)

export type ZReading = z.infer<typeof ZReadingSchema>
