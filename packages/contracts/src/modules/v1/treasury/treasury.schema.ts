import { z } from "zod"

const DateStringSchema = z.string().regex(/^\d{4}-\d{2}-\d{2}$/)
const DateTimeStringSchema = z.string()
const MoneyStringSchema = z.string().min(1)
const CurrencyCodeSchema = z.string().regex(/^[A-Za-z]{3}$/)

function isValidMoneyString(value: string) {
	const parsed = Number(value)
	return Number.isFinite(parsed) && parsed >= 0
}

const NonNegativeMoneyStringSchema = MoneyStringSchema.refine(isValidMoneyString, {
	message: "Amount must be a valid non-negative number.",
})

export const treasuryBankAccountStatuses = ["Active", "Inactive"] as const
export const TreasuryBankAccountStatusSchema = z.enum(treasuryBankAccountStatuses)

export const treasuryTransactionTypes = [
	"Deposit",
	"Withdrawal",
	"Transfer",
	"Bank Charge",
	"Interest",
	"Fund Release",
	"POS Deposit",
	"AP Payment",
	"AR Collection",
	"Adjustment",
] as const
export const TreasuryTransactionTypeSchema = z.enum(treasuryTransactionTypes)

export const treasuryTransactionStatuses = ["Posted", "Reversed"] as const
export const TreasuryTransactionStatusSchema = z.enum(treasuryTransactionStatuses)

export const TreasuryBankAccountSchema = z.object({
	id: z.number().int().positive(),
	accountCode: z.string().nullable(),
	accountName: z.string(),
	bankName: z.string(),
	accountNo: z.string(),
	currencyCode: z.string().nullable(),
	cashGlAccountId: z.number().int().positive().nullable(),
	cashGlAccountCode: z.string().nullable(),
	cashGlAccountTitle: z.string().nullable(),
	openingBalance: MoneyStringSchema,
	currentBalance: MoneyStringSchema,
	lastStatementDate: DateStringSchema.nullable(),
	status: TreasuryBankAccountStatusSchema,
	notes: z.string().nullable(),
	createdAt: DateTimeStringSchema,
	updatedAt: DateTimeStringSchema,
})

export const ListTreasuryBankAccountsSchema = z.object({
	search: z.string().optional(),
	status: TreasuryBankAccountStatusSchema.optional(),
})

export const CreateTreasuryBankAccountSchema = z.object({
	accountCode: z.string().optional(),
	accountName: z.string().min(1),
	bankName: z.string().min(1),
	accountNo: z.string().min(1),
	currencyCode: CurrencyCodeSchema.optional(),
	cashGlAccountId: z.number().int().positive().optional(),
	openingBalance: NonNegativeMoneyStringSchema.optional(),
	currentBalance: NonNegativeMoneyStringSchema.optional(),
	lastStatementDate: DateStringSchema.optional(),
	status: TreasuryBankAccountStatusSchema.optional(),
	notes: z.string().optional(),
})

export const UpdateTreasuryBankAccountSchema = CreateTreasuryBankAccountSchema.extend({
	id: z.number().int().positive(),
})

export const TreasuryBankAccountIdSchema = z.object({
	id: z.number().int().positive(),
})

export const TreasuryBankTransactionSchema = z.object({
	id: z.number().int().positive(),
	bankAccountId: z.number().int().positive(),
	bankAccountName: z.string(),
	bankName: z.string(),
	currencyCode: z.string().nullable(),
	transactionDate: DateStringSchema,
	transactionType: TreasuryTransactionTypeSchema,
	description: z.string(),
	debitAmount: MoneyStringSchema,
	creditAmount: MoneyStringSchema,
	referenceNo: z.string().nullable(),
	glAccountId: z.number().int().positive().nullable(),
	glAccountCode: z.string().nullable(),
	glAccountTitle: z.string().nullable(),
	journalEntryId: z.number().int().positive().nullable(),
	sourceDocumentType: z.string().nullable(),
	sourceDocumentNo: z.string().nullable(),
	transferGroupRef: z.string().nullable(),
	reversalOfId: z.number().int().positive().nullable(),
	status: TreasuryTransactionStatusSchema,
	isReconciled: z.boolean(),
	createdAt: DateTimeStringSchema,
	updatedAt: DateTimeStringSchema,
})

export const ListTreasuryBankTransactionsSchema = z.object({
	bankAccountId: z.number().int().positive().optional(),
	search: z.string().optional(),
	startDate: DateStringSchema.optional(),
	endDate: DateStringSchema.optional(),
	isReconciled: z.boolean().optional(),
})

export const CreateTreasuryBankTransactionSchema = z
	.object({
		bankAccountId: z.number().int().positive(),
		transactionDate: DateStringSchema,
		transactionType: TreasuryTransactionTypeSchema,
		description: z.string().min(1),
		debitAmount: NonNegativeMoneyStringSchema,
		creditAmount: NonNegativeMoneyStringSchema,
		referenceNo: z.string().optional(),
		glAccountId: z.number().int().positive().optional(),
		sourceDocumentType: z.string().optional(),
		sourceDocumentNo: z.string().optional(),
		existingJournalReference: z.string().trim().min(1).max(120).optional(),
		isReconciled: z.boolean().optional(),
	})
	.superRefine((value, ctx) => {
		const debitAmount = Number(value.debitAmount)
		const creditAmount = Number(value.creditAmount)

		if (debitAmount === 0 && creditAmount === 0) {
			ctx.addIssue({
				code: z.ZodIssueCode.custom,
				message: "Enter a debit or credit amount.",
				path: ["debitAmount"],
			})
		}

		if (debitAmount > 0 && creditAmount > 0) {
			ctx.addIssue({
				code: z.ZodIssueCode.custom,
				message: "Provide either a debit or a credit amount, not both.",
				path: ["creditAmount"],
			})
		}
	})

export const TreasuryBankTransactionIdSchema = z.object({
	id: z.number().int().positive(),
})

export const CreateTreasuryTransferSchema = z
	.object({
		fromBankAccountId: z.number().int().positive(),
		toBankAccountId: z.number().int().positive(),
		transactionDate: DateStringSchema,
		amount: NonNegativeMoneyStringSchema,
		description: z.string().min(1),
		referenceNo: z.string().optional(),
	})
	.superRefine((value, ctx) => {
		if (value.fromBankAccountId === value.toBankAccountId) {
			ctx.addIssue({
				code: z.ZodIssueCode.custom,
				message: "Source and destination accounts must be different.",
				path: ["toBankAccountId"],
			})
		}
		if (Number(value.amount) <= 0) {
			ctx.addIssue({
				code: z.ZodIssueCode.custom,
				message: "Transfer amount must be greater than zero.",
				path: ["amount"],
			})
		}
	})

export const TreasuryTransferResultSchema = z.object({
	transferGroupRef: z.string(),
	fromTransaction: TreasuryBankTransactionSchema,
	toTransaction: TreasuryBankTransactionSchema,
})

export const ReverseTreasuryBankTransactionSchema = z.object({
	id: z.number().int().positive(),
	reason: z.string().min(1),
})

export const ImportTreasuryBankStatementSchema = z.object({
	bankAccountId: z.number().int().positive(),
	fileName: z.string().min(1),
	csvContent: z.string().min(1),
})

export const TreasuryBankStatementImportResultSchema = z.object({
	bankAccountId: z.number().int().positive(),
	fileName: z.string(),
	importedCount: z.number().int().nonnegative(),
	skippedCount: z.number().int().nonnegative(),
	duplicateCount: z.number().int().nonnegative(),
	matchedGlCount: z.number().int().nonnegative(),
	unmatchedGlCount: z.number().int().nonnegative(),
	totalDebits: MoneyStringSchema,
	totalCredits: MoneyStringSchema,
	latestTransactionDate: DateStringSchema.nullable(),
})

export const TreasuryCashPositionAccountSchema = z.object({
	bankAccountId: z.number().int().positive(),
	accountName: z.string(),
	bankName: z.string(),
	currencyCode: z.string().nullable(),
	currentBalance: MoneyStringSchema,
	lastStatementDate: DateStringSchema.nullable(),
	status: TreasuryBankAccountStatusSchema,
})

export const GetTreasuryCashPositionSchema = z.object({
	fiscalYear: z.string().optional(),
})

export const TreasuryCashPositionSchema = z.object({
	generatedAt: DateTimeStringSchema,
	activeAccountCount: z.number().int().nonnegative(),
	totalBankBalance: MoneyStringSchema,
	pendingReleaseAmount: MoneyStringSchema,
	availableBalance: MoneyStringSchema,
	accounts: z.array(TreasuryCashPositionAccountSchema),
})

export const ListTreasuryReleaseUtilizationSchema = z.object({
	fiscalYear: z.string().optional(),
	status: z.string().optional(),
	search: z.string().optional(),
})

export const TreasuryReleaseUtilizationSchema = z.object({
	fundReleaseReference: z.string(),
	fundReleaseTitle: z.string(),
	departmentName: z.string(),
	fiscalYear: z.string(),
	fundSource: z.string(),
	releaseStatus: z.string(),
	releasedAmount: MoneyStringSchema,
	utilizedAmount: MoneyStringSchema,
	availableAmount: MoneyStringSchema,
	utilizationRate: z.number().nonnegative(),
	linkedExpenditureCount: z.number().int().nonnegative(),
})

export type TreasuryBankAccount = z.infer<typeof TreasuryBankAccountSchema>
export type TreasuryBankTransaction = z.infer<typeof TreasuryBankTransactionSchema>
export type TreasuryBankStatementImportResult = z.infer<
	typeof TreasuryBankStatementImportResultSchema
>
export type TreasuryCashPosition = z.infer<typeof TreasuryCashPositionSchema>
export type TreasuryReleaseUtilization = z.infer<typeof TreasuryReleaseUtilizationSchema>
