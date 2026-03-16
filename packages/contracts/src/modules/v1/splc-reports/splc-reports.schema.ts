import { z } from "zod"

export const SplcEntrySchema = z.object({
	id: z.number().optional(),
	lineNo: z.number().optional(),
	entryDate: z.string().optional(),
	reference: z.string().optional(),
	receiptQty: z.string().optional(),
	unitCost: z.string().optional(),
	totalCost: z.string().optional(),
	issuesTransfersAdjustments: z.string().optional(),
	accumulatedImpairmentLosses: z.string().optional(),
	adjustedCost: z.string().optional(),
	natureOfRepair: z.string().optional(),
	amount: z.string().optional(),
})

export const SplcReportSchema = z.object({
	id: z.string(),
	splcNo: z.string(),
	entityName: z.string().optional(),
	fundCluster: z.string().optional(),
	semiExpendableProperty: z.string().optional(),
	uacsObjectCode: z.string().optional(),
	repairHistory: z.string().optional(),
	propertyNo: z.string(),
	description: z.string(),
	location: z.string(),
	custodian: z.string(),
	acquisitionCost: z.string(),
	accumulatedDepreciation: z.string(),
	bookValue: z.string(),
	status: z.string(),
	entries: z.array(SplcEntrySchema),
	createdAt: z.string(),
	updatedAt: z.string(),
})

export const SplcIdSchema = z.object({
	id: z.string(),
})

export const CreateSplcReportSchema = z.object({
	entityName: z.string().optional(),
	fundCluster: z.string().optional(),
	semiExpendableProperty: z.string().optional(),
	uacsObjectCode: z.string().optional(),
	repairHistory: z.string().optional(),
	propertyNo: z.string().optional(),
	description: z.string().optional(),
	location: z.string().optional(),
	custodian: z.string().optional(),
	acquisitionCost: z.string().optional(),
	accumulatedDepreciation: z.string().optional(),
	bookValue: z.string().optional(),
	status: z.string().optional(),
	entries: z
		.array(
			z.object({
				entryDate: z.string().optional(),
				reference: z.string().optional(),
				receiptQty: z.string().optional(),
				unitCost: z.string().optional(),
				totalCost: z.string().optional(),
				issuesTransfersAdjustments: z.string().optional(),
				accumulatedImpairmentLosses: z.string().optional(),
				adjustedCost: z.string().optional(),
				natureOfRepair: z.string().optional(),
				amount: z.string().optional(),
			}),
		)
		.optional(),
})

export const UpdateSplcReportSchema = z.object({
	id: z.string(),
	entityName: z.string().optional(),
	fundCluster: z.string().optional(),
	semiExpendableProperty: z.string().optional(),
	uacsObjectCode: z.string().optional(),
	repairHistory: z.string().optional(),
	propertyNo: z.string().optional(),
	description: z.string().optional(),
	location: z.string().optional(),
	custodian: z.string().optional(),
	acquisitionCost: z.string().optional(),
	accumulatedDepreciation: z.string().optional(),
	bookValue: z.string().optional(),
	status: z.string().optional(),
	entries: z
		.array(
			z.object({
				entryDate: z.string().optional(),
				reference: z.string().optional(),
				receiptQty: z.string().optional(),
				unitCost: z.string().optional(),
				totalCost: z.string().optional(),
				issuesTransfersAdjustments: z.string().optional(),
				accumulatedImpairmentLosses: z.string().optional(),
				adjustedCost: z.string().optional(),
				natureOfRepair: z.string().optional(),
				amount: z.string().optional(),
			}),
		)
		.optional(),
})

export type SplcReport = z.infer<typeof SplcReportSchema>
export type SplcEntry = z.infer<typeof SplcEntrySchema>
export type CreateSplcReportInput = z.infer<typeof CreateSplcReportSchema>
export type UpdateSplcReportInput = z.infer<typeof UpdateSplcReportSchema>
