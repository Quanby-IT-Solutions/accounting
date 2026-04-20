import { z } from "zod"

export const FinanceModuleStatusSchema = z.enum([
	"Draft",
	"For Review",
	"Approved",
	"Released",
	"Audited",
])

export const FinanceQuarterSchema = z.enum(["Q1", "Q2", "Q3", "Q4", "Full Year"])

const financeExtraFieldShape = {
	sourceProposalRef: z.string().optional(),
	sourceAllocationRef: z.string().optional(),
	linkedPrNo: z.string().optional(),
	collectionSource: z.string().optional(),
	accountableOffice: z.string().optional(),
	linkedFundReleaseRef: z.string().optional(),
	linkedPoNo: z.string().optional(),
	observationType: z.string().optional(),
	linkedExpenditureRef: z.string().optional(),
	resolutionStatus: z.string().optional(),
}

export const FinanceExtraFieldsSchema = z.object(financeExtraFieldShape)

export const FinanceLineItemSchema = z.object({
	id: z.string().optional(),
	lineNo: z.number().optional(),
	accountCode: z.string().optional(),
	particulars: z.string(),
	amount: z.string(),
	quarter: FinanceQuarterSchema,
	fundSource: z.string(),
	remarks: z.string().optional(),
})

export const FinanceRecordSchema = z.object({
	id: z.string(),
	referenceNo: z.string(),
	title: z.string(),
	department: z.string(),
	departmentId: z.string().optional(),
	fiscalYear: z.string(),
	preparedBy: z.string(),
	preparedByDesignation: z.string().optional(),
	reviewedBy: z.string().optional(),
	reviewedByDesignation: z.string().optional(),
	approvedBy: z.string().optional(),
	approvedByDesignation: z.string().optional(),
	sourceDocumentType: z.string().optional(),
	sourceDocumentNo: z.string().optional(),
	...financeExtraFieldShape,
	status: FinanceModuleStatusSchema,
	lineItems: z.array(FinanceLineItemSchema),
	remarks: z.string().optional(),
	totalAmount: z.string(),
	createdAt: z.string(),
	updatedAt: z.string(),
})

export const FinanceRecordIdSchema = z.object({
	id: z.string(),
})

export const ListFinanceRecordsSchema = z.object({
	status: FinanceModuleStatusSchema.optional(),
	fiscalYear: z.string().optional(),
	search: z.string().optional(),
})

export const CreateFinanceRecordSchema = z.object({
	title: z.string().min(1),
	department: z.string().min(1),
	departmentId: z.string().optional(),
	fiscalYear: z.string().min(1),
	preparedBy: z.string().min(1),
	preparedByDesignation: z.string().optional(),
	reviewedBy: z.string().optional(),
	reviewedByDesignation: z.string().optional(),
	approvedBy: z.string().optional(),
	approvedByDesignation: z.string().optional(),
	sourceDocumentType: z.string().optional(),
	sourceDocumentNo: z.string().optional(),
	...financeExtraFieldShape,
	remarks: z.string().optional(),
	lineItems: z
		.array(
			z.object({
				accountCode: z.string().optional(),
				particulars: z.string().min(1),
				amount: z.string(),
				quarter: FinanceQuarterSchema,
				fundSource: z.string().min(1),
				remarks: z.string().optional(),
			})
		)
		.min(1),
	createdById: z.string().optional(),
})

export const UpdateFinanceRecordSchema = z.object({
	id: z.string(),
	title: z.string().min(1).optional(),
	department: z.string().min(1).optional(),
	departmentId: z.string().optional(),
	fiscalYear: z.string().min(1).optional(),
	preparedBy: z.string().min(1).optional(),
	preparedByDesignation: z.string().optional(),
	reviewedBy: z.string().optional(),
	reviewedByDesignation: z.string().optional(),
	approvedBy: z.string().optional(),
	approvedByDesignation: z.string().optional(),
	sourceDocumentType: z.string().optional(),
	sourceDocumentNo: z.string().optional(),
	...financeExtraFieldShape,
	remarks: z.string().optional(),
	lineItems: z
		.array(
			z.object({
				accountCode: z.string().optional(),
				particulars: z.string().min(1),
				amount: z.string(),
				quarter: FinanceQuarterSchema,
				fundSource: z.string().min(1),
				remarks: z.string().optional(),
			})
		)
		.min(1)
		.optional(),
	updatedById: z.string().optional(),
})

export const SetFinanceRecordStatusSchema = z.object({
	id: z.string(),
	status: FinanceModuleStatusSchema,
	updatedById: z.string().optional(),
})

export type FinanceRecord = z.infer<typeof FinanceRecordSchema>
export type FinanceLineItem = z.infer<typeof FinanceLineItemSchema>
export type FinanceModuleStatus = z.infer<typeof FinanceModuleStatusSchema>
export type FinanceQuarter = z.infer<typeof FinanceQuarterSchema>
export type FinanceExtraFields = z.infer<typeof FinanceExtraFieldsSchema>
export type CreateFinanceRecordInput = z.infer<typeof CreateFinanceRecordSchema>
export type UpdateFinanceRecordInput = z.infer<typeof UpdateFinanceRecordSchema>
export type ListFinanceRecordsInput = z.infer<typeof ListFinanceRecordsSchema>
