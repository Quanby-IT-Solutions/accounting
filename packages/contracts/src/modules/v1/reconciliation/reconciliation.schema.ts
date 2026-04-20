import { z } from "zod"

const DateStringSchema = z.string().regex(/^\d{4}-\d{2}-\d{2}$/)
const DateTimeStringSchema = z.string()
const MoneyStringSchema = z.string().min(1)

function isValidMoneyString(value: string) {
	const parsed = Number(value)
	return Number.isFinite(parsed) && parsed >= 0
}

const NonNegativeMoneyStringSchema = MoneyStringSchema.refine(isValidMoneyString, {
	message: "Amount must be a valid non-negative number.",
})

export const reconciliationSessionStatuses = ["InProgress", "Completed"] as const
export const ReconciliationSessionStatusSchema = z.enum(reconciliationSessionStatuses)

export const reconciliationMatchStatuses = ["Matched", "Unmatched", "Partial", "Flagged"] as const
export const ReconciliationMatchStatusSchema = z.enum(reconciliationMatchStatuses)

export const reconciliationDataSources = [
	"Bank Statement",
	"GL Extract",
	"Treasury Data",
	"Manual Entry",
] as const
export const ReconciliationDataSourceSchema = z.enum(reconciliationDataSources)

export const reconciliationEntryModes = ["csv", "manual"] as const
export const ReconciliationEntryModeSchema = z.enum(reconciliationEntryModes)

export const reconciliationConfidenceLevels = ["High", "Medium", "Low"] as const
export const ReconciliationConfidenceSchema = z.enum(reconciliationConfidenceLevels)

export const reconciliationInternalSources = ["GL", "Treasury", "Manual"] as const
export const ReconciliationInternalSourceSchema = z.enum(reconciliationInternalSources)

export const ReconciliationImportedItemSchema = z.object({
	transactionDate: DateStringSchema,
	amount: NonNegativeMoneyStringSchema,
	externalRef: z.string().optional(),
	description: z.string().optional(),
})

export const ReconciliationSessionSchema = z.object({
	id: z.number().int().positive(),
	period: z.string(),
	dataSource: ReconciliationDataSourceSchema,
	importDate: DateTimeStringSchema,
	status: ReconciliationSessionStatusSchema,
	completedById: z.string().nullable(),
	completedByName: z.string().nullable(),
	totalItems: z.number().int().nonnegative(),
	matchedItems: z.number().int().nonnegative(),
	partialItems: z.number().int().nonnegative(),
	unmatchedItems: z.number().int().nonnegative(),
	flaggedItems: z.number().int().nonnegative(),
	resolvedItems: z.number().int().nonnegative(),
	completionRate: z.number().min(0).max(100),
	createdAt: DateTimeStringSchema,
	updatedAt: DateTimeStringSchema,
})

export const ListReconciliationSessionsSchema = z.object({
	search: z.string().optional(),
	status: ReconciliationSessionStatusSchema.optional(),
})

export const CreateReconciliationSessionSchema = z
	.object({
		period: z.string().min(1),
		dataSource: ReconciliationDataSourceSchema,
		entryMode: ReconciliationEntryModeSchema.optional(),
		fileName: z.string().optional(),
		csvContent: z.string().optional(),
		manualItems: z.array(ReconciliationImportedItemSchema).optional(),
	})
	.superRefine((value, ctx) => {
		const hasCsv = Boolean(value.csvContent?.trim())
		const manualItems = value.manualItems ?? []
		if (!hasCsv && manualItems.length === 0) {
			ctx.addIssue({
				code: z.ZodIssueCode.custom,
				message: "Provide either CSV content or at least one manual reconciliation item.",
				path: ["csvContent"],
			})
		}
	})

export const CompleteReconciliationSessionSchema = z.object({
	id: z.number().int().positive(),
	completedById: z.string().optional(),
})

export const ReconciliationItemSchema = z.object({
	id: z.number().int().positive(),
	sessionId: z.number().int().positive(),
	internalRef: z.string().nullable(),
	externalRef: z.string().nullable(),
	amount: MoneyStringSchema,
	matchStatus: ReconciliationMatchStatusSchema,
	resolutionNotes: z.string().nullable(),
	transactionDate: DateStringSchema.nullable(),
	description: z.string().nullable(),
	confidence: ReconciliationConfidenceSchema.nullable(),
	confidenceScore: z.number().min(0).max(100).nullable(),
	internalSource: ReconciliationInternalSourceSchema.nullable(),
	internalDate: DateStringSchema.nullable(),
	isResolved: z.boolean(),
	createdAt: DateTimeStringSchema,
	updatedAt: DateTimeStringSchema,
})

export const ListReconciliationItemsSchema = z.object({
	sessionId: z.number().int().positive().optional(),
	search: z.string().optional(),
	matchStatus: ReconciliationMatchStatusSchema.optional(),
})

export const UpdateReconciliationItemMatchStatusSchema = z.object({
	id: z.number().int().positive(),
	matchStatus: ReconciliationMatchStatusSchema,
	internalRef: z.string().optional(),
	internalSource: ReconciliationInternalSourceSchema.optional(),
	internalDate: DateStringSchema.optional(),
	resolutionNotes: z.string().optional(),
	confidence: ReconciliationConfidenceSchema.optional(),
})

export type ReconciliationSession = z.infer<typeof ReconciliationSessionSchema>
export type ReconciliationItem = z.infer<typeof ReconciliationItemSchema>
