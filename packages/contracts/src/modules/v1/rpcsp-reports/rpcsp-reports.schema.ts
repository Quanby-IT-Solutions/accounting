import { z } from "zod"

export const RpcspLineSchema = z.object({
	id: z.number().optional(),
	lineNo: z.number().optional(),
	article: z.string().optional(),
	description: z.string().optional(),
	semiExpendablePropertyNo: z.string().optional(),
	unitOfMeasure: z.string().optional(),
	unitValue: z.string(),
	balancePerCardQty: z.string(),
	onHandPerCardQty: z.string(),
	shortageOverageQty: z.string(),
	shortageOverageValue: z.string(),
	remarks: z.string().optional(),
})

export const RpcspReportSchema = z.object({
	id: z.string(),
	rpcspNo: z.string(),
	fundCluster: z.string().optional(),
	forWhich: z.string().optional(),
	nameOfAccountableOfficer: z.string().optional(),
	officialDesignation: z.string().optional(),
	entityName: z.string().optional(),
	dateOfAssumption: z.string().optional(),
	certifiedCorrectBy: z.string().optional(),
	approvedBy: z.string().optional(),
	verifiedBy: z.string().optional(),
	status: z.string(),
	lines: z.array(RpcspLineSchema),
	createdAt: z.string(),
	updatedAt: z.string(),
})

export const RpcspIdSchema = z.object({
	id: z.string(),
})

export const CreateRpcspReportSchema = z.object({
	fundCluster: z.string().optional(),
	forWhich: z.string().optional(),
	nameOfAccountableOfficer: z.string().optional(),
	officialDesignation: z.string().optional(),
	entityName: z.string().optional(),
	dateOfAssumption: z.string().optional(),
	certifiedCorrectBy: z.string().optional(),
	approvedBy: z.string().optional(),
	verifiedBy: z.string().optional(),
	lines: z.array(
		z.object({
			article: z.string().optional(),
			description: z.string().optional(),
			semiExpendablePropertyNo: z.string().optional(),
			unitOfMeasure: z.string().optional(),
			unitValue: z.string(),
			balancePerCardQty: z.string(),
			onHandPerCardQty: z.string(),
			shortageOverageQty: z.string(),
			shortageOverageValue: z.string(),
			remarks: z.string().optional(),
		}),
	),
})

export const UpdateRpcspReportSchema = z.object({
	id: z.string(),
	fundCluster: z.string().optional(),
	forWhich: z.string().optional(),
	nameOfAccountableOfficer: z.string().optional(),
	officialDesignation: z.string().optional(),
	entityName: z.string().optional(),
	dateOfAssumption: z.string().optional(),
	certifiedCorrectBy: z.string().optional(),
	approvedBy: z.string().optional(),
	verifiedBy: z.string().optional(),
	status: z.string().optional(),
	lines: z
		.array(
			z.object({
				article: z.string().optional(),
				description: z.string().optional(),
				semiExpendablePropertyNo: z.string().optional(),
				unitOfMeasure: z.string().optional(),
				unitValue: z.string(),
				balancePerCardQty: z.string(),
				onHandPerCardQty: z.string(),
				shortageOverageQty: z.string(),
				shortageOverageValue: z.string(),
				remarks: z.string().optional(),
			}),
		)
		.optional(),
})

export type RpcspReport = z.infer<typeof RpcspReportSchema>
export type RpcspLine = z.infer<typeof RpcspLineSchema>
export type CreateRpcspReportInput = z.infer<typeof CreateRpcspReportSchema>
export type UpdateRpcspReportInput = z.infer<typeof UpdateRpcspReportSchema>
