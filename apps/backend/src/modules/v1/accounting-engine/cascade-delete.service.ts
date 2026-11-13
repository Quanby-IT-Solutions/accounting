import {
	BadRequestException,
	ConflictException,
	ForbiddenException,
	NotFoundException,
} from "@nestjs/common"

import { canWriteCompanyAccounting, requireCompanyActor } from "@/common/security/actor-policy"

import type { CascadeDatabase, CascadeScope } from "./cascade-delete.database"
import { planCascade } from "./cascade-delete.plan"
import {
	CASCADE_ENTITY_TYPES,
	type CascadeEntityType,
	type CascadePlan,
	type CascadeRequest,
} from "./cascade-delete.types"

export interface CascadePreview {
	entityType: CascadeEntityType
	entityId: string
	documentNumber: string
	label: string
	blocked: boolean
	blockReason: string | null
	confirmationRequired: boolean
	resolvedFrom: CascadePlan["resolvedFrom"]
	warnings: CascadePlan["warnings"]
	notes: string[]
	references: CascadePlan["references"]
	rows: CascadePlan["rows"]
}

export interface CascadeDeleteInput extends CascadeRequest {
	confirmationDocumentNumber?: string | null
}

const ENTITY_TYPES = new Set<string>(CASCADE_ENTITY_TYPES)

export class CascadeDeleteService {
	constructor(private readonly database: CascadeDatabase) {}

	async preview(actorId: string, input: CascadeRequest): Promise<CascadePreview> {
		const actor = await this.assertWriter(actorId)
		const request = parseRequest(input)
		await this.assertCompany(actor.companyId, request)
		const tables = await this.database.load(actor.companyId, request)
		const plan = planCascade(actor.companyId, request, tables)
		if (plan.missing) throw new NotFoundException("Record not found.")
		return toPreview(plan)
	}

	async remove(actorId: string, input: CascadeDeleteInput) {
		const actor = await this.assertWriter(actorId)
		const request = parseRequest(input)
		await this.assertCompany(actor.companyId, request)
		return this.database.transaction(async scope => {
			await scope.lock(actor.companyId, request)
			const tables = await scope.load(actor.companyId, request)
			const plan = planCascade(actor.companyId, request, tables)
			if (plan.missing) throw new NotFoundException("Record not found.")
			if (plan.blocked) {
				throw new ConflictException(plan.blockReason ?? "This record cannot be deleted.")
			}
			assertConfirmation(plan, input.confirmationDocumentNumber)
			await scope.enableBypass()
			for (const operation of plan.operations) {
				await scope.apply(operation, {
					id: actor.id,
					companyId: actor.companyId,
					name: actor.name,
				})
			}
			const deletedCount = plan.operations
				.filter(operation => operation.type === "delete")
				.reduce((sum, operation) => sum + operation.ids.length, 0)
			return {
				deletedCount,
				documentNumber: plan.documentNumber,
				entityType: plan.entityType,
				entityId: plan.entityId,
			}
		})
	}

	private async assertWriter(actorId: string) {
		const actor = await requireCompanyActor(actorId)
		if (!canWriteCompanyAccounting(actor)) {
			throw new ForbiddenException("Accounting write access is required.")
		}
		return actor
	}

	private async assertCompany(companyId: string, request: CascadeRequest) {
		const located = await this.database.locate(request)
		if (!located) throw new NotFoundException("Record not found.")
		if (request.entityType === "billing_record") return
		if (!located.companyId || located.companyId !== companyId) {
			throw new ForbiddenException("Company access denied.")
		}
	}
}

export function parseRequest(input: CascadeRequest): CascadeRequest {
	if (!ENTITY_TYPES.has(input.entityType)) {
		throw new BadRequestException("Unsupported record type.")
	}
	if (!/^[1-9]\d*$/.test(input.id) || !Number.isSafeInteger(Number(input.id))) {
		throw new BadRequestException("A numeric record id is required.")
	}
	return { entityType: input.entityType, id: input.id }
}

function assertConfirmation(plan: CascadePlan, confirmation: string | null | undefined) {
	if (!plan.warnings.length) return
	if ((confirmation ?? "").trim() !== plan.documentNumber) {
		throw new BadRequestException(`Type ${plan.documentNumber} to confirm this delete.`)
	}
}

function toPreview(plan: CascadePlan): CascadePreview {
	return {
		entityType: plan.entityType,
		entityId: plan.entityId,
		documentNumber: plan.documentNumber,
		label: plan.label,
		blocked: plan.blocked,
		blockReason: plan.blockReason,
		confirmationRequired: plan.warnings.length > 0,
		resolvedFrom: plan.resolvedFrom,
		warnings: plan.warnings,
		notes: plan.notes,
		references: plan.references,
		rows: plan.rows,
	}
}

export type CascadeApplyScope = CascadeScope
