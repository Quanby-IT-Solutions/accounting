import { z } from "zod"

export const RpciLineSchema = z.object({
	id: z.number().optional(),
	lineNo: z.number().optional(),
	article: z.string().optional(),
	description: z.string().optional(),
	stockNo: z.string().optional(),
	unitOfMeasure: z.string().optional(),
	balancePerCard: z.string(),
	unitValue: z.string(),
	onHandPerCount: z.string(),
	shortageOverage: z.string(),
	remarks: z.string().optional(),
})

export const RpciReportSchema = z.object({
	id: z.string(),
	rpciNo: z.string(),
	typeOfInventory: z.string().optional(),
	asAtDate: z.string().optional(),
	fundCluster: z.string().optional(),
	nameOfAccountableOfficer: z.string().optional(),
	officialDesignation: z.string().optional(),
	entityName: z.string().optional(),
	dateOfAssumption: z.string().optional(),
	certifiedCorrectBy: z.string().optional(),
	approvedBy: z.string().optional(),
	verifiedBy: z.string().optional(),
	status: z.string(),
	lines: z.array(RpciLineSchema),
	createdAt: z.string(),
	updatedAt: z.string(),
})

export const RpciIdSchema = z.object({
	id: z.string(),
})

const RpciLineInputSchema = z.object({
	article: z.string().optional(),
	description: z.string().optional(),
	stockNo: z.string().optional(),
	unitOfMeasure: z.string().optional(),
	balancePerCard: z.string(),
	unitValue: z.string(),
	onHandPerCount: z.string(),
	shortageOverage: z.string(),
	remarks: z.string().optional(),
})

export const CreateRpciReportSchema = z.object({
	typeOfInventory: z.string().optional(),
	asAtDate: z.string().optional(),
	fundCluster: z.string().optional(),
	nameOfAccountableOfficer: z.string().optional(),
	officialDesignation: z.string().optional(),
	entityName: z.string().optional(),
	dateOfAssumption: z.string().optional(),
	certifiedCorrectBy: z.string().optional(),
	approvedBy: z.string().optional(),
	verifiedBy: z.string().optional(),
	lines: z.array(RpciLineInputSchema),
})

export const UpdateRpciReportSchema = z.object({
	id: z.string(),
	typeOfInventory: z.string().optional(),
	asAtDate: z.string().optional(),
	fundCluster: z.string().optional(),
	nameOfAccountableOfficer: z.string().optional(),
	officialDesignation: z.string().optional(),
	entityName: z.string().optional(),
	dateOfAssumption: z.string().optional(),
	certifiedCorrectBy: z.string().optional(),
	approvedBy: z.string().optional(),
	verifiedBy: z.string().optional(),
	status: z.string().optional(),
	lines: z.array(RpciLineInputSchema).optional(),
})

export type RpciReport = z.infer<typeof RpciReportSchema>
export type RpciLine = z.infer<typeof RpciLineSchema>
export type CreateRpciReportInput = z.infer<typeof CreateRpciReportSchema>
export type UpdateRpciReportInput = z.infer<typeof UpdateRpciReportSchema>
