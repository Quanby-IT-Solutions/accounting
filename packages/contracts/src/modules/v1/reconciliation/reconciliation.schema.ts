import { z } from "zod"

const DateStringSchema = z.string().regex(/^\d{4}-\d{2}-\d{2}$/)
const DateTimeStringSchema = z.string()
const MoneyStringSchema = z.string().min(1)

function isValidMoneyString(value: string) {
	const parsed = Number(value)
	return Number.isFinite(parsed)
}

const SignedMoneyStringSchema = MoneyStringSchema.refine(isValidMoneyString, {
	message: "Amount must be a valid number.",
})

function isValidNonNegativeMoneyString(value: string) {
	const parsed = Number(value)
	return Number.isFinite(parsed) && parsed >= 0
}

const NonNegativeMoneyStringSchema = MoneyStringSchema.refine(isValidNonNegativeMoneyString, {
	message: "Amount must be a valid non-negative number.",
})

export const reconciliationSessionStatuses = ["Open", "InReview", "Closed"] as const
export const ReconciliationSessionStatusSchema = z.enum(reconciliationSessionStatuses)

export const reconciliationItemSides = ["Statement", "Book"] as const
export const ReconciliationItemSideSchema = z.enum(reconciliationItemSides)

export const reconciliationItemSources = [
	"Bank Statement",
	"Manual",
	"Treasury",
	"Payments",
	"AP",
	"AR",
	"Billing",
	"POS Deposit",
] as const
export const ReconciliationItemSourceSchema = z.enum(reconciliationItemSources)

export const reconciliationMatchStatuses = ["Unmatched", "Matched", "Excepted", "Locked"] as const
export const ReconciliationMatchStatusSchema = z.enum(reconciliationMatchStatuses)

export const reconciliationExceptionTypes = [
	"None",
	"Bank Charge",
	"Interest",
	"Duplicate",
	"Timing Difference",
	"Missing Book Entry",
	"Missing Statement Entry",
	"Correction",
] as const
export const ReconciliationExceptionTypeSchema = z.enum(reconciliationExceptionTypes)

export const ReconciliationStatementRowSchema = z.object({
	transactionDate: DateStringSchema,
	amount: SignedMoneyStringSchema,
	reference: z.string().optional(),
	description: z.string().optional(),
})

export const ReconciliationSessionSchema = z.object({
	id: z.number().int().positive(),
	bankAccountId: z.number().int().positive(),
	bankAccountName: z.string(),
	bankName: z.string().nullable(),
	period: z.string(),
	openingBalance: SignedMoneyStringSchema,
	statementBalance: SignedMoneyStringSchema,
	bookBalance: SignedMoneyStringSchema,
	matchedAmount: SignedMoneyStringSchema,
	unreconciledAmount: SignedMoneyStringSchema,
	variance: SignedMoneyStringSchema,
	tolerance: NonNegativeMoneyStringSchema,
	status: ReconciliationSessionStatusSchema,
	notes: z.string().nullable(),
	closedAt: DateTimeStringSchema.nullable(),
	closedById: z.string().nullable(),
	closedByName: z.string().nullable(),
	totalItems: z.number().int().nonnegative(),
	statementItems: z.number().int().nonnegative(),
	bookItems: z.number().int().nonnegative(),
	matchedItems: z.number().int().nonnegative(),
	unmatchedItems: z.number().int().nonnegative(),
	exceptionItems: z.number().int().nonnegative(),
	lockedItems: z.number().int().nonnegative(),
	blockingExceptions: z.number().int().nonnegative(),
	completionRate: z.number().min(0).max(100),
	withinTolerance: z.boolean(),
	exceptionHeavy: z.boolean(),
	createdAt: DateTimeStringSchema,
	updatedAt: DateTimeStringSchema,
})

export const ListReconciliationSessionsSchema = z.object({
	search: z.string().optional(),
	status: ReconciliationSessionStatusSchema.optional(),
	bankAccountId: z.number().int().positive().optional(),
})

export const CreateReconciliationSessionSchema = z.object({
	bankAccountId: z.number().int().positive(),
	period: z
		.string()
		.regex(/^\d{4}-\d{2}$/, "Period must be in YYYY-MM format."),
	openingBalance: SignedMoneyStringSchema.optional(),
	statementBalance: SignedMoneyStringSchema.optional(),
	tolerance: NonNegativeMoneyStringSchema.optional(),
	notes: z.string().optional(),
})

export const CompleteReconciliationSessionSchema = z.object({
	id: z.number().int().positive(),
	completedById: z.string().optional(),
})

export const ReopenReconciliationSessionSchema = z.object({
	id: z.number().int().positive(),
})

export const ExportReconciliationSessionSchema = z.object({
	id: z.number().int().positive(),
})

export const ExportReconciliationSessionResultSchema = z.object({
	fileName: z.string(),
	contentType: z.literal("text/csv"),
	content: z.string(),
})

export const ImportStatementSchema = z
	.object({
		sessionId: z.number().int().positive(),
		fileName: z.string().optional(),
		csvContent: z.string().optional(),
		items: z.array(ReconciliationStatementRowSchema).optional(),
	})
	.superRefine((value, ctx) => {
		const hasCsv = Boolean(value.csvContent?.trim())
		const items = value.items ?? []
		if (!hasCsv && items.length === 0) {
			ctx.addIssue({
				code: z.ZodIssueCode.custom,
				message: "Provide either CSV content or at least one statement row.",
				path: ["csvContent"],
			})
		}
	})

export const AutoMatchSchema = z.object({
	sessionId: z.number().int().positive(),
})

export const ManualMatchSchema = z.object({
	sessionId: z.number().int().positive(),
	statementItemId: z.number().int().positive(),
	bookItemId: z.number().int().positive(),
})

export const UnmatchSchema = z.object({
	itemId: z.number().int().positive(),
})

export const ResolveExceptionSchema = z.object({
	itemId: z.number().int().positive(),
	exceptionType: ReconciliationExceptionTypeSchema,
	resolutionNotes: z.string().min(1, "Resolution notes are required."),
})

export const ReconciliationItemSchema = z.object({
	id: z.number().int().positive(),
	sessionId: z.number().int().positive(),
	side: ReconciliationItemSideSchema,
	sourceModule: ReconciliationItemSourceSchema,
	sourceRef: z.string().nullable(),
	transactionDate: DateStringSchema,
	amount: SignedMoneyStringSchema,
	reference: z.string().nullable(),
	description: z.string().nullable(),
	matchStatus: ReconciliationMatchStatusSchema,
	exceptionType: ReconciliationExceptionTypeSchema,
	matchedItemId: z.number().int().positive().nullable(),
	resolutionNotes: z.string().nullable(),
	lockedAt: DateTimeStringSchema.nullable(),
	isLocked: z.boolean(),
	isResolved: z.boolean(),
	createdAt: DateTimeStringSchema,
	updatedAt: DateTimeStringSchema,
})

export const ListReconciliationItemsSchema = z.object({
	sessionId: z.number().int().positive().optional(),
	side: ReconciliationItemSideSchema.optional(),
	matchStatus: ReconciliationMatchStatusSchema.optional(),
	search: z.string().optional(),
})

export const ReconciliationAuditEventSchema = z.object({
	id: z.number().int().positive(),
	sessionId: z.number().int().positive(),
	itemId: z.number().int().positive().nullable(),
	action: z.string(),
	actorId: z.string().nullable(),
	actorName: z.string().nullable(),
	payload: z.record(z.string(), z.unknown()).nullable(),
	createdAt: DateTimeStringSchema,
})

export const ListReconciliationAuditEventsSchema = z.object({
	sessionId: z.number().int().positive(),
})

export type ReconciliationSession = z.infer<typeof ReconciliationSessionSchema>
export type ReconciliationItem = z.infer<typeof ReconciliationItemSchema>
export type ReconciliationAuditEvent = z.infer<typeof ReconciliationAuditEventSchema>
