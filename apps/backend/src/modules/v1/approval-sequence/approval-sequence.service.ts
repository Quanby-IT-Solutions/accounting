import { Injectable, NotFoundException } from "@nestjs/common"
import { and, asc, desc, eq, inArray } from "drizzle-orm"

import { defaultAppRole, toAppRole, type ApprovalDesignation } from "@repo/contracts"
import { createDBClient } from "@repo/db/client"
import { approvalWorkflows, approvalWorkflowSteps } from "@repo/db/schema"

import type { V1Inputs, V1Outputs } from "@/config/contract-types"

type SequenceOutput = V1Outputs["approvalSequence"]["list"][number]
type UpsertInput = V1Inputs["approvalSequence"]["upsert"]
type ActivateInput = V1Inputs["approvalSequence"]["activate"]

type DocumentType = "PR" | "RIS" | "IAR" | "WMR" | "PERMIT" | "BUDGET"

function toIso(value: Date | null | undefined) {
	return value?.toISOString() ?? new Date(0).toISOString()
}

function getDefaultDesignationLabel(sequenceNo: number): ApprovalDesignation {
	if (sequenceNo <= 1) return "Department Head"
	if (sequenceNo === 2) return "Finance Head"
	return "Local Chief Executive"
}

function normalizeDocType(value: string): DocumentType {
	const normalized = value.trim().toUpperCase()
	if (
		normalized === "PR" ||
		normalized === "RIS" ||
		normalized === "IAR" ||
		normalized === "WMR" ||
		normalized === "PERMIT" ||
		normalized === "BUDGET"
	) {
		return normalized
	}
	if (normalized === "LGU_PERMIT") return "PERMIT"
	if (normalized === "LGU_BUDGET") return "BUDGET"
	if (normalized === "PURCHASE_REQUEST") return "PR"
	return "RIS"
}

@Injectable()
export class ApprovalSequenceService {
	private readonly db = createDBClient()

	async list(documentType?: DocumentType): Promise<SequenceOutput[]> {
		const workflowRows = await this.db
			.select()
			.from(approvalWorkflows)
			.where(documentType ? eq(approvalWorkflows.documentType, documentType) : undefined)
			.orderBy(desc(approvalWorkflows.updatedAt))

		if (workflowRows.length === 0) return []

		const workflowIds = workflowRows.map(row => row.id)
		const stepRows = await this.db
			.select()
			.from(approvalWorkflowSteps)
			.where(inArray(approvalWorkflowSteps.workflowId, workflowIds))
			.orderBy(asc(approvalWorkflowSteps.workflowId), asc(approvalWorkflowSteps.sequenceNo))

		return workflowRows.map(workflow => {
			const steps = stepRows
				.filter(step => step.workflowId === workflow.id)
				.map(step => ({
					id: step.id,
					sequenceNo: step.sequenceNo,
					assigneeRole: toAppRole(step.assigneeRole) ?? defaultAppRole(),
					designationLabel:
						step.designationLabel ?? getDefaultDesignationLabel(step.sequenceNo),
					assigneeUserId: step.assigneeUserId,
					minApprovalsRequired: step.minApprovalsRequired,
					isRequired: step.isRequired,
					canReturn: step.canReturn,
					canReject: step.canReject,
					slaHours: step.slaHours,
				}))

			return {
				id: workflow.id,
				documentType: normalizeDocType(workflow.documentType),
				name: workflow.name,
				description: workflow.description,
				isActive: workflow.isActive,
				steps,
				createdAt: toIso(workflow.createdAt),
				updatedAt: toIso(workflow.updatedAt),
			}
		})
	}

	async upsert(input: UpsertInput): Promise<SequenceOutput> {
		const now = new Date()
		const [existing] = await this.db
			.select()
			.from(approvalWorkflows)
			.where(and(eq(approvalWorkflows.documentType, input.documentType), eq(approvalWorkflows.isActive, true)))
			.orderBy(desc(approvalWorkflows.updatedAt))
			.limit(1)

		let workflowId = existing?.id
		if (workflowId) {
			await this.db
				.update(approvalWorkflows)
				.set({
					name: input.name,
					description: input.description ?? null,
					isActive: input.isActive,
					updatedAt: now,
				})
				.where(eq(approvalWorkflows.id, workflowId))
		} else {
			const [created] = await this.db
				.insert(approvalWorkflows)
				.values({
					documentType: input.documentType,
					name: input.name,
					description: input.description ?? null,
					isActive: input.isActive,
					createdById: input.actorId ?? null,
					createdAt: now,
					updatedAt: now,
				})
				.returning({ id: approvalWorkflows.id })
			workflowId = created?.id
		}

		if (!workflowId) {
			throw new Error("Failed to create approval workflow")
		}

		await this.db.delete(approvalWorkflowSteps).where(eq(approvalWorkflowSteps.workflowId, workflowId))
		await this.db.insert(approvalWorkflowSteps).values(
			input.steps.map(step => ({
				workflowId,
				sequenceNo: step.sequenceNo,
				assigneeRole: step.assigneeRole,
				designationLabel: step.designationLabel ?? getDefaultDesignationLabel(step.sequenceNo),
				assigneeUserId: step.assigneeUserId ?? null,
				minApprovalsRequired: step.minApprovalsRequired,
				isRequired: step.isRequired,
				canReturn: step.canReturn,
				canReject: step.canReject,
				slaHours: step.slaHours ?? null,
				createdAt: now,
				updatedAt: now,
			})),
		)

		if (input.isActive) {
			await this.db
				.update(approvalWorkflows)
				.set({ isActive: false, updatedAt: now })
				.where(and(eq(approvalWorkflows.documentType, input.documentType), eq(approvalWorkflows.isActive, true)))
			await this.db
				.update(approvalWorkflows)
				.set({ isActive: true, updatedAt: now })
				.where(eq(approvalWorkflows.id, workflowId))
		}

		const sequences = await this.list(input.documentType)
		const target = sequences.find(sequence => sequence.id === workflowId)
		if (!target) throw new NotFoundException("Approval workflow not found after upsert")
		return target
	}

	async activate(input: ActivateInput): Promise<SequenceOutput> {
		const now = new Date()
		const [target] = await this.db
			.select({ id: approvalWorkflows.id })
			.from(approvalWorkflows)
			.where(and(eq(approvalWorkflows.id, input.workflowId), eq(approvalWorkflows.documentType, input.documentType)))
			.limit(1)

		if (!target) {
			throw new NotFoundException("Approval workflow not found")
		}

		await this.db
			.update(approvalWorkflows)
			.set({ isActive: false, updatedAt: now })
			.where(eq(approvalWorkflows.documentType, input.documentType))

		await this.db
			.update(approvalWorkflows)
			.set({ isActive: true, updatedAt: now })
			.where(eq(approvalWorkflows.id, input.workflowId))

		const sequences = await this.list(input.documentType)
		const active = sequences.find(sequence => sequence.id === input.workflowId)
		if (!active) throw new NotFoundException("Active workflow not found")
		return active
	}
}
