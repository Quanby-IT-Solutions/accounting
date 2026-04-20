import { z } from "zod"

export const obligationRequestStatuses = ["Draft", "Submitted", "Approved", "Closed"] as const

export const ObligationRequestStatusSchema = z.enum(obligationRequestStatuses)

export const ObligationRequestSchema = z.object({
	id: z.string(),
	obrNo: z.string(),
	prReference: z.string(),
	departmentId: z.string(),
	department: z.string(),
	purpose: z.string(),
	amount: z.string(),
	requiredDate: z.string(),
	status: ObligationRequestStatusSchema,
	fiscalYear: z.string(),
	createdById: z.string(),
	createdAt: z.string(),
	updatedAt: z.string(),
})

export const ObligationRequestIdSchema = z.object({
	id: z.string(),
})

export const ListObligationRequestsSchema = z.object({
	search: z.string().optional(),
	status: ObligationRequestStatusSchema.optional(),
	departmentId: z.string().optional(),
})

export const CreateObligationRequestSchema = z.object({
	prReference: z.string().min(1).optional(),
	departmentId: z.string().min(1).optional(),
	purpose: z.string().min(1),
	amount: z.string().min(1),
	requiredDate: z.string().optional(),
	fiscalYear: z.string().optional(),
	createdById: z.string().optional(),
	status: ObligationRequestStatusSchema.optional(),
})

export const UpdateObligationRequestSchema = z.object({
	id: z.string(),
	prReference: z.string().min(1).optional(),
	departmentId: z.string().min(1).optional(),
	purpose: z.string().min(1).optional(),
	amount: z.string().min(1).optional(),
	requiredDate: z.string().optional(),
	fiscalYear: z.string().optional(),
	createdById: z.string().optional(),
	status: ObligationRequestStatusSchema.optional(),
})

export const SetObligationRequestStatusSchema = z.object({
	id: z.string(),
	status: ObligationRequestStatusSchema,
})

export type ObligationRequest = z.infer<typeof ObligationRequestSchema>
export type CreateObligationRequestInput = z.infer<typeof CreateObligationRequestSchema>
export type UpdateObligationRequestInput = z.infer<typeof UpdateObligationRequestSchema>
