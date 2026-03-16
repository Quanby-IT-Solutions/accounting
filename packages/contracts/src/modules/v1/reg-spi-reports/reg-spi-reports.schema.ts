import { z } from "zod"

export const RegSpiEntrySchema = z.object({
	id: z.number().optional(),
	lineNo: z.number().optional(),
	entryDate: z.string().optional(),
	reference: z.string().optional(),
	iicRrspNo: z.string().optional(),
	semiExpendablePropertyNo: z.string().optional(),
	itemDescription: z.string().optional(),
	estimatedUsefulLife: z.string().optional(),
	issuedQty: z.string(),
	issuedOfficeOfficer: z.string().optional(),
	returnedQty: z.string(),
	returnedOfficeOfficer: z.string().optional(),
	reissuedQty: z.string(),
	reissuedOfficeOfficer: z.string().optional(),
	disposedQty: z.string(),
	balance: z.string(),
	amount: z.string(),
	remarks: z.string().optional(),
})

export const RegSpiReportSchema = z.object({
	id: z.string(),
	regSpiNo: z.string(),
	entityName: z.string().optional(),
	semiExpendableProperty: z.string().optional(),
	fundCluster: z.string().optional(),
	sheetNumber: z.string().optional(),
	status: z.string(),
	entries: z.array(RegSpiEntrySchema),
	createdAt: z.string(),
	updatedAt: z.string(),
})

export const RegSpiIdSchema = z.object({
	id: z.string(),
})

export const CreateRegSpiReportSchema = z.object({
	entityName: z.string().optional(),
	semiExpendableProperty: z.string().optional(),
	fundCluster: z.string().optional(),
	sheetNumber: z.string().optional(),
	entries: z.array(
		z.object({
			entryDate: z.string().optional(),
			reference: z.string().optional(),
			iicRrspNo: z.string().optional(),
			semiExpendablePropertyNo: z.string().optional(),
			itemDescription: z.string().optional(),
			estimatedUsefulLife: z.string().optional(),
			issuedQty: z.string(),
			issuedOfficeOfficer: z.string().optional(),
			returnedQty: z.string(),
			returnedOfficeOfficer: z.string().optional(),
			reissuedQty: z.string(),
			reissuedOfficeOfficer: z.string().optional(),
			disposedQty: z.string(),
			balance: z.string(),
			amount: z.string(),
			remarks: z.string().optional(),
		}),
	),
})

export const UpdateRegSpiReportSchema = z.object({
	id: z.string(),
	entityName: z.string().optional(),
	semiExpendableProperty: z.string().optional(),
	fundCluster: z.string().optional(),
	sheetNumber: z.string().optional(),
	status: z.string().optional(),
	entries: z
		.array(
			z.object({
				entryDate: z.string().optional(),
				reference: z.string().optional(),
				iicRrspNo: z.string().optional(),
				semiExpendablePropertyNo: z.string().optional(),
				itemDescription: z.string().optional(),
				estimatedUsefulLife: z.string().optional(),
				issuedQty: z.string(),
				issuedOfficeOfficer: z.string().optional(),
				returnedQty: z.string(),
				returnedOfficeOfficer: z.string().optional(),
				reissuedQty: z.string(),
				reissuedOfficeOfficer: z.string().optional(),
				disposedQty: z.string(),
				balance: z.string(),
				amount: z.string(),
				remarks: z.string().optional(),
			}),
		)
		.optional(),
})

export type RegSpiReport = z.infer<typeof RegSpiReportSchema>
export type RegSpiEntry = z.infer<typeof RegSpiEntrySchema>
export type CreateRegSpiReportInput = z.infer<typeof CreateRegSpiReportSchema>
export type UpdateRegSpiReportInput = z.infer<typeof UpdateRegSpiReportSchema>
