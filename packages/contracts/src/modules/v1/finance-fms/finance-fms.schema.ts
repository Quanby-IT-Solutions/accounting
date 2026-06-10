import { z } from "zod"

export const FinanceFmsRecordTypeSchema = z.enum([
	"Budget Proposal",
	"Budget Allocation",
	"Fund Release",
	"Revenue Collection",
	"Expenditure Report",
	"Audit Report",
])

export const FinanceFmsStatusSchema = z.enum([
	"Draft",
	"For Review",
	"Approved",
	"Released",
	"Audited",
])

export const FinanceFmsQuarterSchema = z.enum(["Q1", "Q2", "Q3", "Q4", "Full Year"])

export const FinanceFmsLineItemSchema = z.object({
	id: z.string().optional(),
	lineNo: z.number().optional(),
	accountCode: z.string().optional(),
	particulars: z.string(),
	amount: z.string(),
	quarter: FinanceFmsQuarterSchema,
	fundSource: z.string(),
	remarks: z.string().optional(),
})

export const FinanceFmsRecordSchema = z.object({
	id: z.string(),
	referenceNo: z.string(),
	recordType: FinanceFmsRecordTypeSchema,
	title: z.string(),
	department: z.string(),
	fiscalYear: z.string(),
	preparedBy: z.string(),
	preparedByDesignation: z.string().optional(),
	reviewedBy: z.string().optional(),
	reviewedByDesignation: z.string().optional(),
	approvedBy: z.string().optional(),
	approvedByDesignation: z.string().optional(),
	status: FinanceFmsStatusSchema,
	lineItems: z.array(FinanceFmsLineItemSchema),
	remarks: z.string().optional(),
	totalAmount: z.string(),
	createdAt: z.string(),
	updatedAt: z.string(),
})

export const FinanceFmsRecordIdSchema = z.object({
	id: z.string(),
})

export const ListFinanceFmsRecordsSchema = z.object({
	recordType: FinanceFmsRecordTypeSchema.optional(),
	status: FinanceFmsStatusSchema.optional(),
	fiscalYear: z.string().optional(),
	search: z.string().optional(),
})

export const CreateFinanceFmsRecordSchema = z.object({
	recordType: FinanceFmsRecordTypeSchema,
	title: z.string().min(1),
	department: z.string().min(1),
	fiscalYear: z.string().min(1),
	preparedBy: z.string().min(1),
	preparedByDesignation: z.string().optional(),
	reviewedBy: z.string().optional(),
	reviewedByDesignation: z.string().optional(),
	approvedBy: z.string().optional(),
	approvedByDesignation: z.string().optional(),
	remarks: z.string().optional(),
	lineItems: z
		.array(
			z.object({
				accountCode: z.string().optional(),
				particulars: z.string().min(1),
				amount: z.string(),
				quarter: FinanceFmsQuarterSchema,
				fundSource: z.string().min(1),
				remarks: z.string().optional(),
			}),
		)
		.min(1),
	createdById: z.string().optional(),
})

export const UpdateFinanceFmsRecordSchema = z.object({
	id: z.string(),
	recordType: FinanceFmsRecordTypeSchema.optional(),
	title: z.string().min(1).optional(),
	department: z.string().min(1).optional(),
	fiscalYear: z.string().min(1).optional(),
	preparedBy: z.string().min(1).optional(),
	preparedByDesignation: z.string().optional(),
	reviewedBy: z.string().optional(),
	reviewedByDesignation: z.string().optional(),
	approvedBy: z.string().optional(),
	approvedByDesignation: z.string().optional(),
	remarks: z.string().optional(),
	lineItems: z
		.array(
			z.object({
				accountCode: z.string().optional(),
				particulars: z.string().min(1),
				amount: z.string(),
				quarter: FinanceFmsQuarterSchema,
				fundSource: z.string().min(1),
				remarks: z.string().optional(),
			}),
		)
		.min(1)
		.optional(),
	updatedById: z.string().optional(),
})

export const SetFinanceFmsStatusSchema = z.object({
	id: z.string(),
	status: FinanceFmsStatusSchema,
	updatedById: z.string().optional(),
})

export type FinanceFmsRecord = z.infer<typeof FinanceFmsRecordSchema>
export type FinanceFmsLineItem = z.infer<typeof FinanceFmsLineItemSchema>
export type FinanceFmsRecordType = z.infer<typeof FinanceFmsRecordTypeSchema>
export type FinanceFmsStatus = z.infer<typeof FinanceFmsStatusSchema>
export type CreateFinanceFmsRecordInput = z.infer<typeof CreateFinanceFmsRecordSchema>
export type UpdateFinanceFmsRecordInput = z.infer<typeof UpdateFinanceFmsRecordSchema>
export type ListFinanceFmsRecordsInput = z.infer<typeof ListFinanceFmsRecordsSchema>
