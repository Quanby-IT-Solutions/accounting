import { z } from "zod"

import { TaxReconciliationLayoutSchema } from "../../../report-layout.js"

const DateTimeStringSchema = z.string()
const MoneyStringSchema = z.string().min(1)
const MonthPeriodSchema = z.string().regex(/^\d{4}-\d{2}$/)

export const TaxApplicabilitySchema = z.enum(["AP", "AR", "Payroll", "All"])
export const TaxComputationStatusSchema = z.enum([
	"Draft",
	"For Review",
	"Filed",
	"Paid",
	"Amended",
	"Archived",
])
export const TaxValidationIssueSourceSchema = z.enum(["AP", "AR"])
export const TaxFrequencySchema = z.enum(["Monthly", "Quarterly", "Annual"])

export const TaxTypeSchema = z.object({
	id: z.number(),
	code: z.string(),
	name: z.string(),
	rate: MoneyStringSchema,
	applicability: TaxApplicabilitySchema,
	isActive: z.boolean(),
	createdAt: DateTimeStringSchema,
	updatedAt: DateTimeStringSchema,
})

export const ListTaxTypesSchema = z.object({
	search: z.string().optional(),
	isActive: z.boolean().optional(),
	applicability: TaxApplicabilitySchema.optional(),
})

export const CreateTaxTypeSchema = z.object({
	code: z.string().min(1),
	name: z.string().min(1),
	rate: MoneyStringSchema,
	applicability: TaxApplicabilitySchema,
	isActive: z.boolean().optional(),
})

export const UpdateTaxTypeSchema = z.object({
	id: z.number().int().positive(),
	code: z.string().min(1),
	name: z.string().min(1),
	rate: MoneyStringSchema,
	applicability: TaxApplicabilitySchema,
	isActive: z.boolean(),
})

export const TaxTypeIdSchema = z.object({
	id: z.number().int().positive(),
})

export const TaxTemplateSchema = z.object({
	id: z.number(),
	name: z.string(),
	taxTypeId: z.number().int().positive(),
	taxTypeCode: z.string(),
	taxTypeName: z.string(),
	taxRate: MoneyStringSchema,
	applicability: TaxApplicabilitySchema,
	applicableAccountCodes: z.array(z.string()),
	description: z.string().nullable(),
	frequency: TaxFrequencySchema.nullable(),
	nextDueDate: DateTimeStringSchema.nullable(),
	isActive: z.boolean(),
	createdAt: DateTimeStringSchema,
	updatedAt: DateTimeStringSchema,
})

export const ListTaxTemplatesSchema = z.object({
	search: z.string().optional(),
	isActive: z.boolean().optional(),
	taxTypeId: z.number().int().positive().optional(),
})

export const CreateTaxTemplateSchema = z.object({
	name: z.string().min(1),
	taxTypeId: z.number().int().positive(),
	applicableAccountCodes: z.array(z.string().min(1)).min(1),
	description: z.string().optional(),
	frequency: TaxFrequencySchema.optional(),
	nextDueDate: DateTimeStringSchema.optional(),
	isActive: z.boolean().optional(),
})

export const UpdateTaxTemplateSchema = z.object({
	id: z.number().int().positive(),
	name: z.string().min(1),
	taxTypeId: z.number().int().positive(),
	applicableAccountCodes: z.array(z.string().min(1)).min(1),
	description: z.string().optional(),
	frequency: TaxFrequencySchema.optional(),
	nextDueDate: DateTimeStringSchema.optional(),
	isActive: z.boolean(),
})

export const TaxTemplateIdSchema = z.object({
	id: z.number().int().positive(),
})

export const TaxComputationRecordSchema = z.object({
	id: z.number(),
	companyId: z.string(),
	referenceNo: z.string(),
	period: MonthPeriodSchema,
	fiscalYear: z.string().nullable(),
	taxTypeId: z.number().int().positive(),
	taxTypeCode: z.string(),
	taxTypeName: z.string(),
	taxRate: MoneyStringSchema,
	taxableAmount: MoneyStringSchema,
	computedTax: MoneyStringSchema,
	adjustments: MoneyStringSchema,
	finalTax: MoneyStringSchema,
	status: TaxComputationStatusSchema,
	dueDate: DateTimeStringSchema.nullable(),
	// Sales / VAT breakdown for filing support.
	grossSales: MoneyStringSchema,
	taxableSales: MoneyStringSchema,
	exemptSales: MoneyStringSchema,
	zeroRatedSales: MoneyStringSchema,
	outputVat: MoneyStringSchema,
	inputVat: MoneyStringSchema,
	payableAmount: MoneyStringSchema,
	refundableAmount: MoneyStringSchema,
	// Filing + settlement trace.
	filingReference: z.string().nullable(),
	filingDate: DateTimeStringSchema.nullable(),
	paymentReference: z.string().nullable(),
	paidDate: DateTimeStringSchema.nullable(),
	journalEntryId: z.number().int().positive().nullable(),
	treasuryTransactionId: z.number().int().positive().nullable(),
	amendedFromId: z.number().int().positive().nullable(),
	notes: z.string().nullable(),
	createdAt: DateTimeStringSchema,
	updatedAt: DateTimeStringSchema,
})

export const TaxComputationValidationIssueSchema = z.object({
	source: TaxValidationIssueSourceSchema,
	invoiceId: z.number().int().positive(),
	invoiceNo: z.string(),
	lineId: z.number().int().positive(),
	lineNo: z.number().int().positive(),
	accountCode: z.string().nullable(),
	message: z.string(),
	expectedTaxTypeId: z.number().int().positive().nullable(),
	assignedTaxTypeId: z.number().int().positive().nullable(),
	period: MonthPeriodSchema,
})

export const TaxComputationResultSchema = z.object({
	record: TaxComputationRecordSchema,
	validationIssues: z.array(TaxComputationValidationIssueSchema),
	matchedLineCount: z.number().int().nonnegative(),
})

export const ListTaxComputationsSchema = z.object({
	search: z.string().optional(),
	status: TaxComputationStatusSchema.optional(),
	taxTypeId: z.number().int().positive().optional(),
	period: MonthPeriodSchema.optional(),
})

export const CreateTaxComputationSchema = z.object({
	period: MonthPeriodSchema,
	taxTypeId: z.number().int().positive(),
	adjustments: MoneyStringSchema.optional(),
	fiscalYear: z.string().optional(),
	dueDate: DateTimeStringSchema.optional(),
	// Optional manual filing-support figures; default to auto-pulled taxable total.
	grossSales: MoneyStringSchema.optional(),
	exemptSales: MoneyStringSchema.optional(),
	zeroRatedSales: MoneyStringSchema.optional(),
	notes: z.string().optional(),
})

// Status transition input. filingReference is required to move to Filed and
// paymentReference is required to move to Paid (enforced server-side too).
export const UpdateTaxComputationStatusSchema = z.object({
	id: z.number().int().positive(),
	status: TaxComputationStatusSchema,
	filingReference: z.string().optional(),
	filingDate: DateTimeStringSchema.optional(),
	paymentReference: z.string().optional(),
	paidDate: DateTimeStringSchema.optional(),
	journalEntryId: z.number().int().positive().optional(),
	treasuryTransactionId: z.number().int().positive().optional(),
	notes: z.string().optional(),
})

// Amend a Filed/Paid record: clones it into a new Draft linked via amendedFromId
// and marks the original as Amended.
export const AmendTaxComputationSchema = z.object({
	id: z.number().int().positive(),
	adjustments: MoneyStringSchema.optional(),
	notes: z.string().optional(),
})

export const ExportTaxComputationsSchema = z.object({
	status: TaxComputationStatusSchema.optional(),
	taxTypeId: z.number().int().positive().optional(),
	period: MonthPeriodSchema.optional(),
})

export const TaxComputationExportSchema = z.object({
	filename: z.string(),
	csv: z.string(),
	rowCount: z.number().int().nonnegative(),
})

export const ListCanonicalTaxSourcesSchema = z.object({
	period: MonthPeriodSchema,
	applicability: z.enum(["AP", "AR", "All"]).optional(),
})

export const ExportTaxReconciliationSchema = ListCanonicalTaxSourcesSchema.extend({
	layout: TaxReconciliationLayoutSchema.optional(),
})

export const CanonicalTaxSourceSchema = z.object({
	source: TaxValidationIssueSourceSchema,
	invoiceId: z.number().int().positive(),
	invoiceNo: z.string(),
	journalEntryId: z.number().int().positive(),
	journalReference: z.string(),
	lineId: z.number().int().positive(),
	lineNo: z.number().int().positive(),
	description: z.string(),
	documentDate: z.string(),
	accountCode: z.string().nullable(),
	taxTypeId: z.number().int().positive().nullable(),
	lineTotal: MoneyStringSchema,
	outputVat: MoneyStringSchema,
	inputVat: MoneyStringSchema,
	validationMessage: z.string().nullable(),
	period: MonthPeriodSchema,
})

export const CanonicalTaxSourcesSchema = z.object({
	lines: z.array(CanonicalTaxSourceSchema),
	accounts: z.array(z.object({ accountCode: z.string(), accountName: z.string() })),
})

export const AssignCanonicalTaxSourceSchema = z.object({
	source: TaxValidationIssueSourceSchema,
	lineId: z.number().int().positive(),
	accountCode: z.string().min(1),
	taxTypeId: z.number().int().positive(),
})

export type TaxApplicability = z.infer<typeof TaxApplicabilitySchema>
export type TaxComputationStatus = z.infer<typeof TaxComputationStatusSchema>
export type TaxFrequency = z.infer<typeof TaxFrequencySchema>
export type TaxType = z.infer<typeof TaxTypeSchema>
export type TaxTemplate = z.infer<typeof TaxTemplateSchema>
export type TaxComputationRecord = z.infer<typeof TaxComputationRecordSchema>
export type TaxComputationValidationIssue = z.infer<typeof TaxComputationValidationIssueSchema>
export type TaxComputationResult = z.infer<typeof TaxComputationResultSchema>
export type TaxComputationExport = z.infer<typeof TaxComputationExportSchema>
