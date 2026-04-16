import { z } from "zod"

export const LguFmsRecordTypeSchema = z.enum([
	"Budget Proposal",
	"Budget Allocation",
	"Fund Release",
	"Revenue Collection",
	"Expenditure Report",
	"Audit Report",
])

export const LguFmsStatusSchema = z.enum([
	"Draft",
	"For Review",
	"Approved",
	"Released",
	"Audited",
])

export const LguFmsQuarterSchema = z.enum(["Q1", "Q2", "Q3", "Q4", "Full Year"])

export const LguFmsLineItemSchema = z.object({
	id: z.string().optional(),
	lineNo: z.number().optional(),
	accountCode: z.string().optional(),
	particulars: z.string(),
	amount: z.string(),
	quarter: LguFmsQuarterSchema,
	fundSource: z.string(),
	remarks: z.string().optional(),
})

export const LguFmsRecordSchema = z.object({
	id: z.string(),
	referenceNo: z.string(),
	recordType: LguFmsRecordTypeSchema,
	title: z.string(),
	department: z.string(),
	fiscalYear: z.string(),
	preparedBy: z.string(),
	preparedByDesignation: z.string().optional(),
	reviewedBy: z.string().optional(),
	reviewedByDesignation: z.string().optional(),
	approvedBy: z.string().optional(),
	approvedByDesignation: z.string().optional(),
	status: LguFmsStatusSchema,
	lineItems: z.array(LguFmsLineItemSchema),
	remarks: z.string().optional(),
	totalAmount: z.string(),
	createdAt: z.string(),
	updatedAt: z.string(),
})

export const LguFmsRecordIdSchema = z.object({
	id: z.string(),
})

export const ListLguFmsRecordsSchema = z.object({
	recordType: LguFmsRecordTypeSchema.optional(),
	status: LguFmsStatusSchema.optional(),
	fiscalYear: z.string().optional(),
	search: z.string().optional(),
})

export const CreateLguFmsRecordSchema = z.object({
	recordType: LguFmsRecordTypeSchema,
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
				quarter: LguFmsQuarterSchema,
				fundSource: z.string().min(1),
				remarks: z.string().optional(),
			}),
		)
		.min(1),
	createdById: z.string().optional(),
})

export const UpdateLguFmsRecordSchema = z.object({
	id: z.string(),
	recordType: LguFmsRecordTypeSchema.optional(),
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
				quarter: LguFmsQuarterSchema,
				fundSource: z.string().min(1),
				remarks: z.string().optional(),
			}),
		)
		.min(1)
		.optional(),
	updatedById: z.string().optional(),
})

export const SetLguFmsStatusSchema = z.object({
	id: z.string(),
	status: LguFmsStatusSchema,
	updatedById: z.string().optional(),
})

export type LguFmsRecord = z.infer<typeof LguFmsRecordSchema>
export type LguFmsLineItem = z.infer<typeof LguFmsLineItemSchema>
export type LguFmsRecordType = z.infer<typeof LguFmsRecordTypeSchema>
export type LguFmsStatus = z.infer<typeof LguFmsStatusSchema>
export type CreateLguFmsRecordInput = z.infer<typeof CreateLguFmsRecordSchema>
export type UpdateLguFmsRecordInput = z.infer<typeof UpdateLguFmsRecordSchema>
export type ListLguFmsRecordsInput = z.infer<typeof ListLguFmsRecordsSchema>
