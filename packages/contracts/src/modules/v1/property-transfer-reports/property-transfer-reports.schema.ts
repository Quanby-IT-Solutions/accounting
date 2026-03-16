import { z } from "zod"

export const PropertyTransferReportItemSchema = z.object({
	id: z.number().optional(),
	lineNo: z.number().optional(),
	dateAcquired: z.string().optional(),
	propertyNo: z.string().optional(),
	description: z.string(),
	amount: z.string(),
	conditionOfPpe: z.string(),
})

export const PropertyTransferReportSchema = z.object({
	id: z.number(),
	ptrNo: z.string(),
	entityName: z.string().optional(),
	fundCluster: z.string().optional(),
	fromAccountableOfficerAgencyFundCluster: z.string().optional(),
	toAccountableOfficerAgencyFundCluster: z.string().optional(),
	ptrDate: z.string().optional(),
	transferType: z.string().optional(),
	othersSpecify: z.string().optional(),
	reasonForTransfer: z.string(),
	approvedBySig: z.string().optional(),
	approvedByName: z.string().optional(),
	approvedByDesignation: z.string().optional(),
	approvedByDate: z.string().optional(),
	releasedIssuedBySig: z.string().optional(),
	releasedIssuedByName: z.string().optional(),
	releasedIssuedByDesignation: z.string().optional(),
	releasedIssuedByDate: z.string().optional(),
	receivedBySig: z.string().optional(),
	receivedByName: z.string().optional(),
	receivedByDesignation: z.string().optional(),
	receivedByDate: z.string().optional(),
	items: z.array(PropertyTransferReportItemSchema),
	status: z.string(),
	createdAt: z.string(),
	updatedAt: z.string(),
	createdById: z.string().optional(),
	approvedById: z.string().optional(),
})

export const PropertyTransferReportIdSchema = z.object({
	id: z.string(),
})

export const CreatePropertyTransferReportSchema = z.object({
	entityName: z.string().optional(),
	fundCluster: z.string().optional(),
	fromAccountableOfficerAgencyFundCluster: z.string().optional(),
	toAccountableOfficerAgencyFundCluster: z.string().optional(),
	ptrDate: z.string().optional(),
	transferType: z.string().optional(),
	othersSpecify: z.string().optional(),
	reasonForTransfer: z.string(),
	approvedBySig: z.string().optional(),
	approvedByName: z.string().optional(),
	approvedByDesignation: z.string().optional(),
	approvedByDate: z.string().optional(),
	releasedIssuedBySig: z.string().optional(),
	releasedIssuedByName: z.string().optional(),
	releasedIssuedByDesignation: z.string().optional(),
	releasedIssuedByDate: z.string().optional(),
	receivedBySig: z.string().optional(),
	receivedByName: z.string().optional(),
	receivedByDesignation: z.string().optional(),
	receivedByDate: z.string().optional(),
	items: z.array(
		z.object({
			dateAcquired: z.string().optional(),
			propertyNo: z.string().optional(),
			description: z.string(),
			amount: z.string(),
			conditionOfPpe: z.string(),
		}),
	),
})

export const UpdatePropertyTransferReportSchema = z.object({
	id: z.string(),
	entityName: z.string().optional(),
	fundCluster: z.string().optional(),
	fromAccountableOfficerAgencyFundCluster: z.string().optional(),
	toAccountableOfficerAgencyFundCluster: z.string().optional(),
	ptrDate: z.string().optional(),
	transferType: z.string().optional(),
	othersSpecify: z.string().optional(),
	reasonForTransfer: z.string().optional(),
	approvedBySig: z.string().optional(),
	approvedByName: z.string().optional(),
	approvedByDesignation: z.string().optional(),
	approvedByDate: z.string().optional(),
	releasedIssuedBySig: z.string().optional(),
	releasedIssuedByName: z.string().optional(),
	releasedIssuedByDesignation: z.string().optional(),
	releasedIssuedByDate: z.string().optional(),
	receivedBySig: z.string().optional(),
	receivedByName: z.string().optional(),
	receivedByDesignation: z.string().optional(),
	receivedByDate: z.string().optional(),
	status: z.string().optional(),
	items: z
		.array(
			z.object({
				dateAcquired: z.string().optional(),
				propertyNo: z.string().optional(),
				description: z.string(),
				amount: z.string(),
				conditionOfPpe: z.string(),
			}),
		)
		.optional(),
})

export type PropertyTransferReport = z.infer<typeof PropertyTransferReportSchema>
export type PropertyTransferReportItem = z.infer<typeof PropertyTransferReportItemSchema>
export type CreatePropertyTransferReportInput = z.infer<typeof CreatePropertyTransferReportSchema>
export type UpdatePropertyTransferReportInput = z.infer<typeof UpdatePropertyTransferReportSchema>
