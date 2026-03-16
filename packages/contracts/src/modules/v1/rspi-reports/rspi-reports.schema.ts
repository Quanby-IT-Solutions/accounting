import { z } from "zod"

export const RspiLineSchema = z.object({
	id: z.number().optional(),
	lineNo: z.number().optional(),
	icsNo: z.string().optional(),
	responsibilityCenterCode: z.string().optional(),
	semiExpendablePropertyNo: z.string().optional(),
	itemDescription: z.string().optional(),
	unit: z.string().optional(),
	quantityIssued: z.string(),
	unitCost: z.string(),
	amount: z.string(),
})

export const RspiReportSchema = z.object({
	id: z.string(),
	rspiNo: z.string(),
	entityName: z.string().optional(),
	fundCluster: z.string().optional(),
	serialNo: z.string().optional(),
	reportDate: z.string().optional(),
	certifiedBy: z.string().optional(),
	postedBy: z.string().optional(),
	certificationDate: z.string().optional(),
	status: z.string(),
	lines: z.array(RspiLineSchema),
	createdAt: z.string(),
	updatedAt: z.string(),
})

export const RspiIdSchema = z.object({
	id: z.string(),
})

export const CreateRspiReportSchema = z.object({
	entityName: z.string().optional(),
	fundCluster: z.string().optional(),
	serialNo: z.string().optional(),
	reportDate: z.string().optional(),
	certifiedBy: z.string().optional(),
	postedBy: z.string().optional(),
	certificationDate: z.string().optional(),
	lines: z.array(
		z.object({
			icsNo: z.string().optional(),
			responsibilityCenterCode: z.string().optional(),
			semiExpendablePropertyNo: z.string().optional(),
			itemDescription: z.string().optional(),
			unit: z.string().optional(),
			quantityIssued: z.string(),
			unitCost: z.string(),
			amount: z.string(),
		}),
	),
})

export const UpdateRspiReportSchema = z.object({
	id: z.string(),
	entityName: z.string().optional(),
	fundCluster: z.string().optional(),
	serialNo: z.string().optional(),
	reportDate: z.string().optional(),
	certifiedBy: z.string().optional(),
	postedBy: z.string().optional(),
	certificationDate: z.string().optional(),
	status: z.string().optional(),
	lines: z
		.array(
			z.object({
				icsNo: z.string().optional(),
				responsibilityCenterCode: z.string().optional(),
				semiExpendablePropertyNo: z.string().optional(),
				itemDescription: z.string().optional(),
				unit: z.string().optional(),
				quantityIssued: z.string(),
				unitCost: z.string(),
				amount: z.string(),
			}),
		)
		.optional(),
})

export type RspiReport = z.infer<typeof RspiReportSchema>
export type RspiLine = z.infer<typeof RspiLineSchema>
export type CreateRspiReportInput = z.infer<typeof CreateRspiReportSchema>
export type UpdateRspiReportInput = z.infer<typeof UpdateRspiReportSchema>
