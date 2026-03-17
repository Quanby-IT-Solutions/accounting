import { z } from "zod"

const PpelcEntrySchema = z.object({
	entryDate: z.string().optional(),
	reference: z.string().optional(),
	qty: z.string().optional(),
	receiptQty: z.string().optional(),
	unitCost: z.string().optional(),
	totalCost: z.string().optional(),
	accumulatedDepreciation: z.string().optional(),
	accumulatedImpairmentLosses: z.string().optional(),
	adjustmentsIssuesTransfer: z.string().optional(),
	adjustedCost: z.string().optional(),
	repairHistory: z.string().optional(),
	natureOfRepair: z.string().optional(),
	amount: z.string().optional(),
})

const PpelcValuesSchema = z.object({
	entityName: z.string().optional(),
	fundCluster: z.string().optional(),
	propertyPlantEquipment: z.string().optional(),
	description: z.string().optional(),
	objectAccountCode: z.string().optional(),
	estimatedUsefulLife: z.string().optional(),
	rateOfDepreciation: z.string().optional(),
	period: z.string().optional(),
	assetClass: z.string().optional(),
	beginningBalance: z.string().optional(),
	additions: z.string().optional(),
	deductions: z.string().optional(),
	endingBalance: z.string().optional(),
})

export const PpelcReportSchema = z.object({
	id: z.string(),
	values: PpelcValuesSchema,
	tableRows: z.array(PpelcEntrySchema).optional(),
	status: z.string(),
	updatedAt: z.string(),
	updatedBy: z.string(),
})

export const PpelcReportIdSchema = z.object({
	id: z.string(),
})

export const CreatePpelcReportSchema = z.object({
	values: PpelcValuesSchema,
	tableRows: z.array(PpelcEntrySchema).optional(),
})

export const UpdatePpelcReportSchema = z.object({
	id: z.string(),
	values: PpelcValuesSchema.optional(),
	tableRows: z.array(PpelcEntrySchema).optional(),
	status: z.string().optional(),
})

export const PpelcReportListSchema = z.array(PpelcReportSchema)

export type PpelcReport = z.infer<typeof PpelcReportSchema>
export type PpelcReportIdInput = z.infer<typeof PpelcReportIdSchema>
export type CreatePpelcReportInput = z.infer<typeof CreatePpelcReportSchema>
export type UpdatePpelcReportInput = z.infer<typeof UpdatePpelcReportSchema>
export type PpelcReportList = z.infer<typeof PpelcReportListSchema>
