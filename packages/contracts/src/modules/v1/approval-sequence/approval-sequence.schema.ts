import { z } from "zod"

export const ApprovalDocumentTypeSchema = z.enum(["PR", "RIS", "IAR", "WMR", "LGU_PERMIT", "LGU_BUDGET"])

import {
	APP_ROLES,
	APPROVAL_DESIGNATIONS,
} from "../../../app-roles.js"

export const ApprovalRoleSchema = z.enum(APP_ROLES)
export const ApprovalDesignationSchema = z.enum(APPROVAL_DESIGNATIONS)

export const ApprovalSequenceStepSchema = z.object({
	id: z.number().optional(),
	sequenceNo: z.number().int().positive(),
	assigneeRole: ApprovalRoleSchema,
	designationLabel: z.string().min(1),
	assigneeUserId: z.string().nullable().optional(),
	minApprovalsRequired: z.number().int().positive().default(1),
	isRequired: z.boolean().default(true),
	canReturn: z.boolean().default(true),
	canReject: z.boolean().default(true),
	slaHours: z.number().int().positive().nullable().optional(),
})

export const ApprovalSequenceSchema = z.object({
	id: z.number(),
	documentType: ApprovalDocumentTypeSchema,
	name: z.string(),
	description: z.string().nullable().optional(),
	isActive: z.boolean(),
	steps: z.array(ApprovalSequenceStepSchema),
	createdAt: z.string(),
	updatedAt: z.string(),
})

export const ListApprovalSequenceSchema = z.object({
	documentType: ApprovalDocumentTypeSchema.optional(),
})

export const UpsertApprovalSequenceSchema = z.object({
	documentType: ApprovalDocumentTypeSchema,
	name: z.string().min(1),
	description: z.string().optional(),
	isActive: z.boolean().default(true),
	steps: z.array(ApprovalSequenceStepSchema).min(1),
	actorId: z.string().optional(),
})

export const ActivateApprovalSequenceSchema = z.object({
	documentType: ApprovalDocumentTypeSchema,
	workflowId: z.number().int().positive(),
	actorId: z.string().optional(),
})

export type ApprovalSequence = z.infer<typeof ApprovalSequenceSchema>
export type ApprovalSequenceStep = z.infer<typeof ApprovalSequenceStepSchema>
