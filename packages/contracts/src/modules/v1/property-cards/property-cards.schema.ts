import { z } from "zod"

const PropertyCardEntrySchema = z.object({
	entryDate: z.string().optional(),
	referenceParNo: z.string().optional(),
	receiptQty: z.string().optional(),
	issueTransferDisposalQty: z.string().optional(),
	issueTransferDisposalOfficeOfficer: z.string().optional(),
	balanceQty: z.string().optional(),
	amount: z.string().optional(),
	remarks: z.string().optional(),
})

const PropertyCardValuesSchema = z.object({
	entityName: z.string().optional(),
	fundCluster: z.string().optional(),
	propertyPlantEquipment: z.string().optional(),
	propertyNumber: z.string().optional(),
	description: z.string().optional(),
})

export const PropertyCardSchema = z.object({
	id: z.string(),
	values: PropertyCardValuesSchema,
	tableRows: z.array(PropertyCardEntrySchema).optional(),
	status: z.string(),
	updatedAt: z.string(),
	updatedBy: z.string(),
})

export const PropertyCardIdSchema = z.object({
	id: z.string(),
})

export const CreatePropertyCardSchema = z.object({
	values: PropertyCardValuesSchema,
	tableRows: z.array(PropertyCardEntrySchema).optional(),
})

export const UpdatePropertyCardSchema = z.object({
	id: z.string(),
	values: PropertyCardValuesSchema.optional(),
	tableRows: z.array(PropertyCardEntrySchema).optional(),
})

export const PropertyCardListSchema = z.array(PropertyCardSchema)

export type PropertyCard = z.infer<typeof PropertyCardSchema>
export type PropertyCardIdInput = z.infer<typeof PropertyCardIdSchema>
export type CreatePropertyCardInput = z.infer<typeof CreatePropertyCardSchema>
export type UpdatePropertyCardInput = z.infer<typeof UpdatePropertyCardSchema>
export type PropertyCardList = z.infer<typeof PropertyCardListSchema>
