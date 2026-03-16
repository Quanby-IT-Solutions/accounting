import { z } from "zod"

export const RpcppeLineSchema = z.object({
	id: z.number().optional(),
	lineNo: z.number().optional(),
	article: z.string().optional(),
	description: z.string().optional(),
	propertyNumber: z.string().optional(),
	unitOfMeasure: z.string().optional(),
	unitValue: z.string(),
	quantityPerPropertyCard: z.string(),
	quantityPerPhysicalCount: z.string(),
	shortageOverageQuantity: z.string(),
	shortageOverageValue: z.string(),
	remarks: z.string().optional(),
})

export const RpcppeLineInputSchema = z.object({
	article: z.string().optional(),
	description: z.string().optional(),
	propertyNumber: z.string().optional(),
	unitOfMeasure: z.string().optional(),
	unitValue: z.string(),
	quantityPerPropertyCard: z.string(),
	quantityPerPhysicalCount: z.string(),
	shortageOverageQuantity: z.string(),
	shortageOverageValue: z.string(),
	remarks: z.string().optional(),
})

export const RpcppeReportSchema = z.object({
	id: z.string(),
	rpcppeNo: z.string(),
	typeOfPropertyPlantEquipment: z.string().optional().nullable(),
	fundCluster: z.string().optional().nullable(),
	nameOfAccountableOfficer: z.string().optional().nullable(),
	officialDesignation: z.string().optional().nullable(),
	entityName: z.string().optional().nullable(),
	dateOfAssumption: z.string().optional().nullable(),
	inventoryCommitteeSignature: z.string().optional().nullable(),
	headOfAgencySignature: z.string().optional().nullable(),
	coaRepresentativeSignature: z.string().optional().nullable(),
	status: z.string(),
	lines: z.array(RpcppeLineSchema),
	createdAt: z.string(),
	updatedAt: z.string(),
})

export const RpcppeIdSchema = z.object({ id: z.string() })

export const CreateRpcppeReportSchema = z.object({
	typeOfPropertyPlantEquipment: z.string().optional(),
	fundCluster: z.string().optional(),
	nameOfAccountableOfficer: z.string().optional(),
	officialDesignation: z.string().optional(),
	entityName: z.string().optional(),
	dateOfAssumption: z.string().optional(),
	inventoryCommitteeSignature: z.string().optional(),
	headOfAgencySignature: z.string().optional(),
	coaRepresentativeSignature: z.string().optional(),
	lines: z.array(RpcppeLineInputSchema),
})

export const UpdateRpcppeReportSchema = z.object({
	id: z.string(),
	typeOfPropertyPlantEquipment: z.string().optional(),
	fundCluster: z.string().optional(),
	nameOfAccountableOfficer: z.string().optional(),
	officialDesignation: z.string().optional(),
	entityName: z.string().optional(),
	dateOfAssumption: z.string().optional(),
	inventoryCommitteeSignature: z.string().optional(),
	headOfAgencySignature: z.string().optional(),
	coaRepresentativeSignature: z.string().optional(),
	status: z.string().optional(),
	lines: z.array(RpcppeLineInputSchema).optional(),
})

export type RpcppeLineInput = z.infer<typeof RpcppeLineInputSchema>
export type RpcppeReport = z.infer<typeof RpcppeReportSchema>
