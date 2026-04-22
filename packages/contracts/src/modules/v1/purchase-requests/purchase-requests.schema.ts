import { z } from "zod"

export const PurchaseRequestItemSchema = z.object({
	id: z.number().optional(),
	lineNo: z.number().optional(),
	stockNo: z.string().optional(),
	unit: z.string().optional(),
	description: z.string(),
	quantity: z.string(),
	unitCost: z.string(),
	totalCost: z.string().optional(),
	remarks: z.string().optional(),
})

export const PurchaseRequestSchema = z.object({
	id: z.string(),
	prNo: z.string(),
	projectTitle: z.string(),
	purpose: z.string(),
	entityName: z.string(),
	fundCluster: z.string(),
	fundSource: z.string(),
	fundType: z.string(),
	officeSection: z.string(),
	responsibilityCenterCode: z.string().optional(),
	requestedBy: z.string().optional(),
	designation: z.string().optional(),
	approvedBy: z.string().optional(),
	ppmpNo: z.string().optional(),
	appNo: z.string().optional(),
	appItemId: z.string().optional(),
	appItemCode: z.string().optional(),
	allocationReferenceNo: z.string().optional(),
	fundReleaseReferenceNo: z.string().optional(),
	releasedBudgetAmount: z.string().optional(),
	reservedAmount: z.string().optional(),
	items: z.array(PurchaseRequestItemSchema),
	status: z.string(),
	createdAt: z.string(),
	updatedAt: z.string(),
})

export const PurchaseRequestIdSchema = z.object({
	id: z.string(),
})

export const CreatePurchaseRequestSchema = z.object({
	projectTitle: z.string(),
	purpose: z.string(),
	entityName: z.string(),
	fundCluster: z.string(),
	fundSource: z.string(),
	fundType: z.string(),
	officeSection: z.string(),
	responsibilityCenterCode: z.string().optional(),
	requestedBy: z.string().optional(),
	designation: z.string().optional(),
	approvedBy: z.string().optional(),
	ppmpNo: z.string().optional(),
	appNo: z.string().optional(),
	appItemId: z.string().optional(),
	appItemCode: z.string().optional(),
	allocationReferenceNo: z.string().optional(),
	fundReleaseReferenceNo: z.string().optional(),
	releasedBudgetAmount: z.string().optional(),
	reservedAmount: z.string().optional(),
	items: z.array(
		z.object({
			stockNo: z.string().optional(),
			unit: z.string().optional(),
			description: z.string(),
			quantity: z.string(),
			unitCost: z.string(),
			remarks: z.string().optional(),
		}),
	),
})

export const UpdatePurchaseRequestSchema = z.object({
	id: z.string(),
	projectTitle: z.string().optional(),
	purpose: z.string().optional(),
	entityName: z.string().optional(),
	fundCluster: z.string().optional(),
	fundSource: z.string().optional(),
	fundType: z.string().optional(),
	officeSection: z.string().optional(),
	responsibilityCenterCode: z.string().optional(),
	requestedBy: z.string().optional(),
	designation: z.string().optional(),
	approvedBy: z.string().optional(),
	ppmpNo: z.string().optional(),
	appNo: z.string().optional(),
	appItemId: z.string().optional(),
	appItemCode: z.string().optional(),
	allocationReferenceNo: z.string().optional(),
	fundReleaseReferenceNo: z.string().optional(),
	releasedBudgetAmount: z.string().optional(),
	reservedAmount: z.string().optional(),
	status: z.string().optional(),
	items: z
		.array(
			z.object({
				stockNo: z.string().optional(),
				unit: z.string().optional(),
				description: z.string(),
				quantity: z.string(),
				unitCost: z.string(),
				remarks: z.string().optional(),
			}),
		)
		.optional(),
})

export type PurchaseRequest = z.infer<typeof PurchaseRequestSchema>
export type PurchaseRequestItem = z.infer<typeof PurchaseRequestItemSchema>
export type CreatePurchaseRequestInput = z.infer<typeof CreatePurchaseRequestSchema>
export type UpdatePurchaseRequestInput = z.infer<typeof UpdatePurchaseRequestSchema>
