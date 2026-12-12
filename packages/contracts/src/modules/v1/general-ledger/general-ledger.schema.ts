import { z } from "zod"

import { LedgerReportLayoutSchema } from "../../../report-layout.js"

const DateStringSchema = z.string().regex(/^\d{4}-\d{2}-\d{2}$/)
const DateTimeStringSchema = z.string()
const MoneyStringSchema = z.string().min(1)
const ExchangeRateStringSchema = z.string().min(1)
const CurrencyCodeSchema = z.string().regex(/^[A-Za-z]{3}$/)

export const GlChartAccountClassificationInputSchema = z.enum([
	"Asset",
	"Contra Asset",
	"Liability",
	"Equity",
	"Revenue",
	"Expense",
	"Other",
])

export const GlNormalBalanceSchema = z.enum(["debit", "credit"])

export const GlChartAccountSchema = z.object({
	id: z.number(),
	accountCode: z.string(),
	accountName: z.string(),
	title: z.string(),
	classification: z.string().nullable(),
	normalBalance: GlNormalBalanceSchema.nullable(),
	isActive: z.boolean(),
	createdAt: DateTimeStringSchema,
	updatedAt: DateTimeStringSchema,
})

export const ListGlChartAccountsSchema = z.object({
	search: z.string().optional(),
	classification: z.string().optional(),
	isActive: z.boolean().optional(),
})

export const CreateGlChartAccountSchema = z.object({
	accountCode: z.string().min(1),
	title: z.string().min(1),
	classification: GlChartAccountClassificationInputSchema,
	normalBalance: GlNormalBalanceSchema.optional(),
	isActive: z.boolean().optional(),
})

export const UpdateGlChartAccountSchema = z.object({
	id: z.number(),
	accountCode: z.string().min(1).optional(),
	title: z.string().min(1).optional(),
	classification: GlChartAccountClassificationInputSchema.optional(),
	normalBalance: GlNormalBalanceSchema.optional(),
	isActive: z.boolean().optional(),
})

export const GlChartAccountIdSchema = z.object({
	id: z.number(),
})

export const GlJournalEntryStatusSchema = z.enum(["Draft", "For Review", "Posted", "Reversed"])

export const GlJournalEntryLineSchema = z.object({
	id: z.number(),
	lineNo: z.number(),
	accountId: z.number().nullable(),
	accountCode: z.string(),
	accountTitle: z.string(),
	classification: z.string().nullable(),
	debitAmount: MoneyStringSchema,
	creditAmount: MoneyStringSchema,
	currencyAmount: MoneyStringSchema,
	remarks: z.string().nullable(),
})

export const GlSourceTraceSchema = z.object({
	sourceModule: z.string().nullable(),
	sourceDocumentType: z.string().nullable(),
	sourceDocumentId: z.string().nullable(),
	sourceReference: z.string().nullable(),
	branchId: z.number().nullable(),
	branchName: z.string().nullable(),
	terminalId: z.number().nullable(),
	terminalCode: z.string().nullable(),
	customerId: z.number().nullable(),
	customerName: z.string().nullable(),
	supplierId: z.number().nullable(),
	supplierName: z.string().nullable(),
})

export const GlJournalEntrySchema = z.object({
	id: z.number(),
	referenceNo: z.string(),
	entryDate: DateStringSchema,
	description: z.string(),
	/** Display-only explanation from an unambiguous company-owned linked book record. */
	sourceDescription: z.string().nullable().optional(),
	periodId: z.number().nullable(),
	period: z.string(),
	currencyCode: z.string().nullable(),
	currencyName: z.string().nullable(),
	exchangeRate: ExchangeRateStringSchema,
	status: GlJournalEntryStatusSchema,
	fiscalYear: z.string(),
	totalDebit: MoneyStringSchema,
	totalCredit: MoneyStringSchema,
	notes: z.string().nullable(),
	isManual: z.boolean(),
	reversedEntryId: z.number().int().positive().nullable(),
	source: GlSourceTraceSchema,
	createdAt: DateTimeStringSchema,
	updatedAt: DateTimeStringSchema,
	lines: z.array(GlJournalEntryLineSchema),
})

export const GlJournalEntryLineInputSchema = z.object({
	accountId: z.number().int().positive(),
	debitAmount: MoneyStringSchema,
	creditAmount: MoneyStringSchema,
	remarks: z.string().optional(),
})

export const ListGlJournalEntriesSchema = z.object({
	/** Manual General Journal entries; "general" remains a compatibility alias. Omitted/all: complete GL. */
	journalScope: z.enum(["all", "general", "manual"]).optional(),
	status: GlJournalEntryStatusSchema.optional(),
	search: z.string().optional(),
	fiscalYear: z.string().optional(),
	periodId: z.number().int().positive().optional(),
	accountId: z.number().int().positive().optional(),
	dateFrom: DateStringSchema.optional(),
	dateTo: DateStringSchema.optional(),
	sourceModule: z.string().optional(),
	branchId: z.number().int().positive().optional(),
	terminalId: z.number().int().positive().optional(),
	customerId: z.number().int().positive().optional(),
	supplierId: z.number().int().positive().optional(),
})

export const GlSourceTraceInputSchema = z.object({
	sourceModule: z.string().optional(),
	sourceDocumentType: z.string().optional(),
	sourceDocumentId: z.string().optional(),
	sourceReference: z.string().max(255).optional(),
	branchId: z.number().int().positive().optional(),
	terminalId: z.number().int().positive().optional(),
	customerId: z.number().int().positive().optional(),
	supplierId: z.number().int().positive().optional(),
})

export const CreateGlJournalEntrySchema = z.object({
	entryDate: DateStringSchema,
	description: z.string().min(1),
	periodId: z.number().int().positive(),
	currencyCode: CurrencyCodeSchema.optional(),
	lines: z.array(GlJournalEntryLineInputSchema).min(2),
	notes: z.string().optional(),
	source: GlSourceTraceInputSchema.optional(),
	createdById: z.string().optional(),
})

export const UpdateGlJournalEntrySchema = z.object({
	id: z.number(),
	entryDate: DateStringSchema,
	description: z.string().min(1),
	periodId: z.number().int().positive(),
	currencyCode: CurrencyCodeSchema.optional(),
	lines: z.array(GlJournalEntryLineInputSchema).min(2),
	notes: z.string().optional(),
	source: GlSourceTraceInputSchema.optional(),
	updatedById: z.string().optional(),
})

export const GlJournalEntryIdSchema = z.object({
	id: z.number(),
})

export const PostGlJournalEntrySchema = z.object({
	id: z.number(),
	updatedById: z.string().optional(),
})

export const ReverseGlJournalEntrySchema = z.object({
	id: z.number(),
	reason: z.string().optional(),
	reversedById: z.string().optional(),
})

export const ReviewGlJournalEntrySchema = z.object({
	id: z.number(),
	reviewedById: z.string().optional(),
})

export const GlPeriodStatusSchema = z.enum(["Open", "Closed"])

export const GlPeriodSchema = z.object({
	id: z.number(),
	fiscalYear: z.string(),
	periodNo: z.number(),
	label: z.string(),
	status: GlPeriodStatusSchema,
	closedAt: DateTimeStringSchema.nullable(),
	closedById: z.string().nullable(),
	createdAt: DateTimeStringSchema,
	updatedAt: DateTimeStringSchema,
})

export const ListGlPeriodsSchema = z.object({
	fiscalYear: z.string().optional(),
})

export const CreateGlPeriodSchema = z.object({
	fiscalYear: z.string().min(1),
	periodNo: z.number().int().min(1).max(13),
	label: z.string().min(1),
})

export const UpdateGlPeriodStatusSchema = z.object({
	id: z.number(),
	updatedById: z.string().optional(),
})

export const GlCurrencySchema = z.object({
	currencyCode: z.string(),
	name: z.string(),
	exchangeRateToPhp: ExchangeRateStringSchema,
	isBase: z.boolean(),
	isActive: z.boolean(),
	createdAt: DateTimeStringSchema,
	updatedAt: DateTimeStringSchema,
})

export const ListGlCurrenciesSchema = z.object({
	search: z.string().optional(),
	isActive: z.boolean().optional(),
})

export const CreateGlCurrencySchema = z.object({
	currencyCode: CurrencyCodeSchema,
	name: z.string().min(1),
	exchangeRateToPhp: ExchangeRateStringSchema,
	isBase: z.boolean().optional(),
	isActive: z.boolean().optional(),
})

export const UpdateGlCurrencySchema = z.object({
	currencyCode: CurrencyCodeSchema,
	name: z.string().min(1).optional(),
	exchangeRateToPhp: ExchangeRateStringSchema.optional(),
	isBase: z.boolean().optional(),
	isActive: z.boolean().optional(),
})

export const GlCurrencyIdSchema = z.object({
	currencyCode: CurrencyCodeSchema,
})

export const GlBalanceTrendPointSchema = z.object({
	bucket: z.string(),
	balance: MoneyStringSchema,
	debitTotal: MoneyStringSchema,
	creditTotal: MoneyStringSchema,
})

export const GlAccountBalanceTrendSchema = z.object({
	accountId: z.number(),
	accountCode: z.string(),
	title: z.string(),
	classification: z.string().nullable(),
	currentBalance: MoneyStringSchema,
	totalDebit: MoneyStringSchema,
	totalCredit: MoneyStringSchema,
	points: z.array(GlBalanceTrendPointSchema),
})

export const ListGlAccountBalanceTrendSchema = z.object({
	classification: z.string().optional(),
	startDate: DateStringSchema.optional(),
	endDate: DateStringSchema.optional(),
})

// ── Account ledger (the core GL view: posted activity by account with running balance) ──

const LedgerDimensionFiltersSchema = z.object({
	sourceModule: z.string().optional(),
	branchId: z.number().int().positive().optional(),
	terminalId: z.number().int().positive().optional(),
	customerId: z.number().int().positive().optional(),
	supplierId: z.number().int().positive().optional(),
})

export const GlLedgerBookLineSchema = z.object({
	date: DateStringSchema,
	dateLabel: z.string(),
	particular: z.string(),
	ref: z.enum(["SDJ", "CRJ", "CDJ", "PJ", "GJ"]),
	amount: MoneyStringSchema,
})

export const GlLedgerBookSectionSchema = z.object({
	accountCode: z.string(),
	accountName: z.string(),
	classification: z.string().nullable(),
	normalBalance: GlNormalBalanceSchema,
	year: z.number().int(),
	debitLines: z.array(GlLedgerBookLineSchema),
	creditLines: z.array(GlLedgerBookLineSchema),
	debitTotal: MoneyStringSchema,
	creditTotal: MoneyStringSchema,
	endingBalance: MoneyStringSchema,
	endingDateLabel: z.string(),
	endingSide: GlNormalBalanceSchema,
})

export const GetGlLedgerBookSchema = z.object({
	year: z.number().int().min(1900).max(9999),
	month: z.number().int().min(1).max(12).optional(),
	accountCode: z.string().optional(),
	search: z.string().optional(),
	accountFrom: z.string().optional(),
	accountTo: z.string().optional(),
	hideInactive: z.boolean().optional(),
})

export const GetGlAccountLedgerSchema = LedgerDimensionFiltersSchema.extend({
	accountId: z.number().int().positive().optional(),
	accountCode: z.string().min(1).optional(),
	periodId: z.number().int().positive().optional(),
	fiscalYear: z.string().optional(),
	dateFrom: DateStringSchema.optional(),
	dateTo: DateStringSchema.optional(),
})

export const GlLedgerLineSchema = z.object({
	lineId: z.number(),
	entryId: z.number(),
	entryDate: DateStringSchema,
	period: z.string().optional(),
	referenceNo: z.string(),
	description: z.string(),
	accountCode: z.string(),
	accountTitle: z.string(),
	debit: MoneyStringSchema,
	credit: MoneyStringSchema,
	runningBalance: MoneyStringSchema,
	remarks: z.string().nullable(),
	source: GlSourceTraceSchema,
})

export const GlAccountLedgerSchema = z.object({
	accountId: z.number(),
	accountCode: z.string(),
	title: z.string(),
	classification: z.string().nullable(),
	normalBalance: GlNormalBalanceSchema,
	beginningBalance: MoneyStringSchema,
	totalDebit: MoneyStringSchema,
	totalCredit: MoneyStringSchema,
	endingBalance: MoneyStringSchema,
	// True when net debit/credit movement contradicts the account's normal balance,
	// i.e. the ledger source data looks inconsistent and should be surfaced as a warning.
	hasImbalanceWarning: z.boolean(),
	lines: z.array(GlLedgerLineSchema),
})

// ── Ledger export (audited CSV for the current filter set) ──

export const ExportGlLedgerSchema = LedgerDimensionFiltersSchema.extend({
	layout: LedgerReportLayoutSchema.optional(),
	accountId: z.number().int().positive().optional(),
	accountCode: z.string().min(1).optional(),
	status: GlJournalEntryStatusSchema.optional(),
	periodId: z.number().int().positive().optional(),
	fiscalYear: z.string().optional(),
	dateFrom: DateStringSchema.optional(),
	dateTo: DateStringSchema.optional(),
	exportedById: z.string().optional(),
})

export const GlLedgerExportSchema = z.object({
	fileName: z.string(),
	mimeType: z.string(),
	rowCount: z.number(),
	content: z.string(),
	generatedAt: DateTimeStringSchema,
})

export type GlChartAccount = z.infer<typeof GlChartAccountSchema>
export type GlJournalEntry = z.infer<typeof GlJournalEntrySchema>
export type GlJournalEntryLine = z.infer<typeof GlJournalEntryLineSchema>
export type GlPeriod = z.infer<typeof GlPeriodSchema>
export type GlCurrency = z.infer<typeof GlCurrencySchema>
export type GlAccountBalanceTrend = z.infer<typeof GlAccountBalanceTrendSchema>
export type GlAccountLedger = z.infer<typeof GlAccountLedgerSchema>
export type GlLedgerLine = z.infer<typeof GlLedgerLineSchema>
export type GlLedgerExport = z.infer<typeof GlLedgerExportSchema>
export type GlNormalBalance = z.infer<typeof GlNormalBalanceSchema>
