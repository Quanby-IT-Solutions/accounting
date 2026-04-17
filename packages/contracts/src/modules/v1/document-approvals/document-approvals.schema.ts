import { z } from "zod"

import { ApprovalDocumentTypeSchema, ApprovalRoleSchema } from "../approval-sequence/approval-sequence.schema.js"

export const DocumentApprovalStatusSchema = z.enum([
	"Draft",
	"Submitted",
	"InReview",
	"Approved",
	"Returned",
	"Rejected",
	"Cancelled",
])

export const DocumentApprovalStepStatusSchema = z.enum([
	"Pending",
	"Approved",
	"Returned",
	"Rejected",
	"Skipped",
])

export const SubmitDocumentApprovalSchema = z.object({
	documentType: ApprovalDocumentTypeSchema,
	documentNo: z.string().min(1),
	documentPk: z.string().min(1),
	submittedById: z.string().optional(),
	remarks: z.string().optional(),
})

export const DocumentApprovalInboxSchema = z.object({
	role: ApprovalRoleSchema,
})

export const DocumentApprovalActionSchema = z.object({
	documentType: ApprovalDocumentTypeSchema,
	documentNo: z.string().min(1),
	action: z.enum(["approve", "return", "reject"]),
	actorRole: ApprovalRoleSchema,
	actorUserId: z.string().optional(),
	remarks: z.string().optional(),
})

export const DocumentApprovalStepSchema = z.object({
	id: z.number(),
	sequenceNo: z.number(),
	assigneeRole: ApprovalRoleSchema.nullable(),
	designationLabel: z.string().nullable(),
	assigneeUserId: z.string().nullable().optional(),
	status: DocumentApprovalStepStatusSchema,
	actionAt: z.string().nullable(),
	actionRemarks: z.string().nullable(),
})

export const DocumentApprovalSummarySchema = z.object({
	id: z.number(),
	documentType: ApprovalDocumentTypeSchema,
	documentNo: z.string(),
	documentPk: z.string(),
	status: DocumentApprovalStatusSchema,
	currentSequenceNo: z.number(),
	workflowId: z.number().nullable(),
	nextAssigneeRole: ApprovalRoleSchema.nullable(),
	nextDesignationLabel: z.string().nullable(),
	submittedAt: z.string().nullable(),
	finalApprovedAt: z.string().nullable(),
	remarks: z.string().nullable(),
	steps: z.array(DocumentApprovalStepSchema),
})

export const DocumentApprovalInboxItemSchema = z.object({
	documentType: ApprovalDocumentTypeSchema,
	documentNo: z.string(),
	documentPk: z.string(),
	status: DocumentApprovalStatusSchema,
	currentSequenceNo: z.number(),
	pendingAt: z.string().nullable(),
	requiredAssigneeRole: ApprovalRoleSchema.nullable(),
	designationLabel: z.string().nullable(),
	remarks: z.string().nullable(),
})

export type DocumentApprovalSummary = z.infer<typeof DocumentApprovalSummarySchema>
