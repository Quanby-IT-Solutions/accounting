import { z } from "zod"

export const ItrItemSchema = z.object({
	id: z.number().optional(),
	lineNo: z.number().optional(),
	dateAcquired: z.string().optional(),
	itemNo: z.string().optional(),
	icsNo: z.string().optional(),
	icsDate: z.string().optional(),
	description: z.string().optional(),
	amount: z.string(),
	conditionOfInventory: z.string().optional(),
})

export const ItrReportSchema = z.object({
	id: z.string(),
	itrNo: z.string(),
	entityName: z.string().optional(),
	fundCluster: z.string().optional(),
	fromAccountableOfficer: z.string().optional(),
	toAccountableOfficer: z.string().optional(),
	transferDate: z.string().optional(),
	transferType: z.string().optional(),
	status: z.string(),
	items: z.array(ItrItemSchema),
	createdAt: z.string(),
	updatedAt: z.string(),
})

export const ItrIdSchema = z.object({
	id: z.string(),
})

export const CreateItrReportSchema = z.object({
	entityName: z.string().optional(),
	fundCluster: z.string().optional(),
	fromAccountableOfficer: z.string().optional(),
	toAccountableOfficer: z.string().optional(),
	transferDate: z.string().optional(),
	transferType: z.string().optional(),
	items: z.array(
		z.object({
			dateAcquired: z.string().optional(),
			itemNo: z.string().optional(),
			icsNo: z.string().optional(),
			icsDate: z.string().optional(),
			description: z.string().optional(),
			amount: z.string(),
			conditionOfInventory: z.string().optional(),
		}),
	),
})

export const UpdateItrReportSchema = z.object({
	id: z.string(),
	entityName: z.string().optional(),
	fundCluster: z.string().optional(),
	fromAccountableOfficer: z.string().optional(),
	toAccountableOfficer: z.string().optional(),
	transferDate: z.string().optional(),
	transferType: z.string().optional(),
	status: z.string().optional(),
	items: z
		.array(
			z.object({
				dateAcquired: z.string().optional(),
				itemNo: z.string().optional(),
				icsNo: z.string().optional(),
				icsDate: z.string().optional(),
				description: z.string().optional(),
				amount: z.string(),
				conditionOfInventory: z.string().optional(),
			}),
		)
		.optional(),
})

export type ItrReport = z.infer<typeof ItrReportSchema>
export type ItrItem = z.infer<typeof ItrItemSchema>
export type CreateItrReportInput = z.infer<typeof CreateItrReportSchema>
export type UpdateItrReportInput = z.infer<typeof UpdateItrReportSchema>
