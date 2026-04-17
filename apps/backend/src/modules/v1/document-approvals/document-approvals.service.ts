import { BadRequestException, ForbiddenException, Injectable, NotFoundException } from "@nestjs/common"
import { and, asc, desc, eq } from "drizzle-orm"

import { defaultAppRole, toAppRole, type ApprovalDesignation } from "@repo/contracts"
import { createDBClient } from "@repo/db/client"
import {
	approvalWorkflowSteps,
	approvalWorkflows,
	documentApprovalSteps,
	documentApprovals,
} from "@repo/db/schema"

import type { V1Inputs, V1Outputs } from "@/config/contract-types"

type SubmitInput = V1Inputs["documentApprovals"]["submit"]
type ActionInput = V1Inputs["documentApprovals"]["act"]
type InboxInput = V1Inputs["documentApprovals"]["inbox"]
type SummaryOutput = V1Outputs["documentApprovals"]["submit"]
type InboxItemOutput = V1Outputs["documentApprovals"]["inbox"][number]

function toIso(value: Date | null | undefined): string | null {
	return value?.toISOString() ?? null
}

function getDefaultDesignationLabel(sequenceNo: number): ApprovalDesignation {
	if (sequenceNo <= 1) return "Department Head"
	if (sequenceNo === 2) return "Finance Head"
	return "Local Chief Executive"
}

@Injectable()
export class DocumentApprovalsService {
	private readonly db = createDBClient()

	private async resolveActiveWorkflow(documentType: string) {
		const [workflow] = await this.db
			.select()
			.from(approvalWorkflows)
			.where(and(eq(approvalWorkflows.documentType, documentType), eq(approvalWorkflows.isActive, true)))
			.orderBy(desc(approvalWorkflows.updatedAt))
			.limit(1)
		return workflow ?? null
	}

	private async getSummary(documentType: string, documentNo: string): Promise<SummaryOutput> {
		const [doc] = await this.db
			.select()
			.from(documentApprovals)
			.where(and(eq(documentApprovals.documentType, documentType), eq(documentApprovals.documentNo, documentNo)))
			.limit(1)

		if (!doc) {
			throw new NotFoundException("Document approval record not found")
		}

		const steps = await this.db
			.select()
			.from(documentApprovalSteps)
			.where(eq(documentApprovalSteps.documentApprovalId, doc.id))
			.orderBy(asc(documentApprovalSteps.sequenceNo))

		const pendingStep =
			steps.find(step => step.sequenceNo === doc.currentSequenceNo && step.status === "Pending") ?? null

		return {
			id: doc.id,
			documentType: doc.documentType as SummaryOutput["documentType"],
			documentNo: doc.documentNo,
			documentPk: doc.documentPk,
			status: doc.status as SummaryOutput["status"],
			currentSequenceNo: doc.currentSequenceNo,
			workflowId: doc.workflowId,
			nextAssigneeRole: pendingStep?.assigneeRole ? (toAppRole(pendingStep.assigneeRole) ?? defaultAppRole()) : null,
			nextDesignationLabel:
				pendingStep?.designationLabel ?? (pendingStep ? getDefaultDesignationLabel(pendingStep.sequenceNo) : null),
			submittedAt: toIso(doc.submittedAt),
			finalApprovedAt: toIso(doc.finalApprovedAt),
			remarks: doc.remarks,
			steps: steps.map(step => ({
				id: step.id,
				sequenceNo: step.sequenceNo,
				assigneeRole: step.assigneeRole ? (toAppRole(step.assigneeRole) ?? defaultAppRole()) : null,
				designationLabel: step.designationLabel ?? getDefaultDesignationLabel(step.sequenceNo),
				assigneeUserId: step.assigneeUserId,
				status: step.status as SummaryOutput["steps"][number]["status"],
				actionAt: toIso(step.actionAt),
				actionRemarks: step.actionRemarks,
			})),
		}
	}

	async submit(input: SubmitInput): Promise<SummaryOutput> {
		const now = new Date()
		const workflow = await this.resolveActiveWorkflow(input.documentType)
		if (!workflow) {
			throw new BadRequestException(`No active approval workflow configured for ${input.documentType}`)
		}

		const workflowSteps = await this.db
			.select()
			.from(approvalWorkflowSteps)
			.where(eq(approvalWorkflowSteps.workflowId, workflow.id))
			.orderBy(asc(approvalWorkflowSteps.sequenceNo))

		if (workflowSteps.length === 0) {
			throw new BadRequestException(`Active workflow ${workflow.name} has no steps`)
		}

		const [existing] = await this.db
			.select({ id: documentApprovals.id })
			.from(documentApprovals)
			.where(and(eq(documentApprovals.documentType, input.documentType), eq(documentApprovals.documentNo, input.documentNo)))
			.limit(1)

		let documentApprovalId = existing?.id

		if (documentApprovalId) {
			await this.db
				.update(documentApprovals)
				.set({
					documentPk: input.documentPk,
					workflowId: workflow.id,
					currentSequenceNo: workflowSteps[0]?.sequenceNo ?? 1,
					status: "InReview",
					submittedById: input.submittedById ?? null,
					submittedAt: now,
					finalApprovedById: null,
					finalApprovedAt: null,
					remarks: input.remarks ?? null,
					updatedAt: now,
				})
				.where(eq(documentApprovals.id, documentApprovalId))

			await this.db
				.delete(documentApprovalSteps)
				.where(eq(documentApprovalSteps.documentApprovalId, documentApprovalId))
		} else {
			const [created] = await this.db
				.insert(documentApprovals)
				.values({
					documentType: input.documentType,
					documentNo: input.documentNo,
					documentPk: input.documentPk,
					workflowId: workflow.id,
					currentSequenceNo: workflowSteps[0]?.sequenceNo ?? 1,
					status: "InReview",
					submittedById: input.submittedById ?? null,
					submittedAt: now,
					remarks: input.remarks ?? null,
					createdAt: now,
					updatedAt: now,
				})
				.returning({ id: documentApprovals.id })

			documentApprovalId = created?.id
		}

		if (!documentApprovalId) {
			throw new Error("Failed to submit document approval")
		}

		await this.db.insert(documentApprovalSteps).values(
			workflowSteps.map(step => ({
				documentApprovalId,
				sequenceNo: step.sequenceNo,
				assigneeRole: step.assigneeRole,
				assigneeUserId: step.assigneeUserId,
				designationLabel: step.designationLabel ?? getDefaultDesignationLabel(step.sequenceNo),
				status: "Pending",
				createdAt: now,
				updatedAt: now,
			})),
		)

		return this.getSummary(input.documentType, input.documentNo)
	}

	async inbox(input: InboxInput): Promise<InboxItemOutput[]> {
		const rows = await this.db
			.select({
				documentType: documentApprovals.documentType,
				documentNo: documentApprovals.documentNo,
				documentPk: documentApprovals.documentPk,
				status: documentApprovals.status,
				currentSequenceNo: documentApprovals.currentSequenceNo,
				submittedAt: documentApprovals.submittedAt,
				remarks: documentApprovals.remarks,
				requiredAssigneeRole: documentApprovalSteps.assigneeRole,
				designationLabel: documentApprovalSteps.designationLabel,
				stepStatus: documentApprovalSteps.status,
				stepSeq: documentApprovalSteps.sequenceNo,
			})
			.from(documentApprovals)
			.innerJoin(
				documentApprovalSteps,
				and(
					eq(documentApprovalSteps.documentApprovalId, documentApprovals.id),
					eq(documentApprovalSteps.sequenceNo, documentApprovals.currentSequenceNo),
				),
			)
			.where(
				and(
					eq(documentApprovalSteps.status, "Pending"),
					eq(documentApprovalSteps.assigneeRole, input.role),
				),
			)
			.orderBy(desc(documentApprovals.updatedAt))

		return rows.map(row => ({
			documentType: row.documentType as InboxItemOutput["documentType"],
			documentNo: row.documentNo,
			documentPk: row.documentPk,
			status: row.status as InboxItemOutput["status"],
			currentSequenceNo: row.currentSequenceNo,
			pendingAt: toIso(row.submittedAt),
			requiredAssigneeRole: row.requiredAssigneeRole
				? (toAppRole(row.requiredAssigneeRole) ?? defaultAppRole())
				: null,
			designationLabel: row.designationLabel ?? getDefaultDesignationLabel(row.stepSeq),
			remarks: row.remarks,
		}))
	}

	async act(input: ActionInput): Promise<SummaryOutput> {
		const now = new Date()
		const [doc] = await this.db
			.select()
			.from(documentApprovals)
			.where(and(eq(documentApprovals.documentType, input.documentType), eq(documentApprovals.documentNo, input.documentNo)))
			.limit(1)

		if (!doc) {
			throw new NotFoundException("Document approval record not found")
		}

		if (doc.status === "Approved" || doc.status === "Rejected" || doc.status === "Cancelled") {
			throw new BadRequestException(`Cannot act on document with status ${doc.status}`)
		}

		const [currentStep] = await this.db
			.select()
			.from(documentApprovalSteps)
			.where(
				and(
					eq(documentApprovalSteps.documentApprovalId, doc.id),
					eq(documentApprovalSteps.sequenceNo, doc.currentSequenceNo),
					eq(documentApprovalSteps.status, "Pending"),
				),
			)
			.limit(1)

		if (!currentStep) {
			throw new BadRequestException("No pending approval step found")
		}

		if (currentStep.assigneeRole && currentStep.assigneeRole !== input.actorRole) {
			throw new ForbiddenException(
				`Only ${currentStep.assigneeRole} can act on current sequence (${doc.currentSequenceNo})`,
			)
		}

		if (currentStep.assigneeUserId && currentStep.assigneeUserId !== (input.actorUserId ?? null)) {
			throw new ForbiddenException(
				`This approval step is assigned to a different user for sequence ${doc.currentSequenceNo}`,
			)
		}

		const actionStatus =
			input.action === "approve"
				? "Approved"
				: input.action === "return"
					? "Returned"
					: "Rejected"

		await this.db
			.update(documentApprovalSteps)
			.set({
				status: actionStatus,
				actionAt: now,
				actionRemarks: input.remarks ?? null,
				updatedAt: now,
			})
			.where(eq(documentApprovalSteps.id, currentStep.id))

		if (input.action === "approve") {
			const [nextStep] = await this.db
				.select()
				.from(documentApprovalSteps)
				.where(
					and(
						eq(documentApprovalSteps.documentApprovalId, doc.id),
						eq(documentApprovalSteps.status, "Pending"),
					),
				)
				.orderBy(asc(documentApprovalSteps.sequenceNo))
				.limit(1)

			if (nextStep) {
				await this.db
					.update(documentApprovals)
					.set({
						currentSequenceNo: nextStep.sequenceNo,
						status: "InReview",
						updatedAt: now,
					})
					.where(eq(documentApprovals.id, doc.id))
			} else {
				await this.db
					.update(documentApprovals)
					.set({
						status: "Approved",
						finalApprovedById: input.actorUserId ?? null,
						finalApprovedAt: now,
						updatedAt: now,
					})
					.where(eq(documentApprovals.id, doc.id))
			}
		} else if (input.action === "return") {
			await this.db
				.update(documentApprovals)
				.set({ status: "Returned", updatedAt: now })
				.where(eq(documentApprovals.id, doc.id))
		} else {
			await this.db
				.update(documentApprovals)
				.set({ status: "Rejected", updatedAt: now })
				.where(eq(documentApprovals.id, doc.id))
		}

		return this.getSummary(input.documentType, input.documentNo)
	}
}
