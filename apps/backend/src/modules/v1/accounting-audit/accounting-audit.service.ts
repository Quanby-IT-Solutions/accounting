import { BadRequestException, Injectable } from "@nestjs/common"
import { and, desc, eq, gte, ilike, isNull, lte, or } from "drizzle-orm"

import { createDBClient } from "@repo/db/client"
import { auditLogs, users } from "@repo/db/schema"

import type { V1Inputs, V1Outputs } from "@/config/contract-types"

import { accountingSourceHref } from "./accounting-audit.rules"

type ListInput = NonNullable<V1Inputs["accountingAudit"]["list"]>
type EventOutput = V1Outputs["accountingAudit"]["list"][number]

const ACTIONS = new Set([
	"create",
	"read",
	"update",
	"delete",
	"post",
	"void",
	"refund",
	"return",
	"login",
	"logout",
	"backup",
	"restore_test",
	"export",
])

@Injectable()
export class AccountingAuditService {
	private readonly db = createDBClient()

	async list(input: ListInput, actorId: string): Promise<EventOutput[]> {
		const [actor] = await this.db
			.select({ companyId: users.companyId, branchId: users.branchId })
			.from(users)
			.where(eq(users.id, actorId))
			.limit(1)
		if (!actor?.companyId)
			throw new BadRequestException(
				"The authenticated user is not assigned to a company workspace."
			)
		if (actor.branchId && input.branchId && input.branchId !== actor.branchId) {
			throw new BadRequestException("The selected branch is outside the authenticated workspace.")
		}
		const search = input.search?.trim()
		const action =
			input.action && ACTIONS.has(input.action)
				? (input.action as (typeof auditLogs.action.enumValues)[number])
				: null
		const conditions = [
			eq(auditLogs.companyId, actor.companyId),
			actor.branchId
				? or(eq(auditLogs.branchId, actor.branchId), isNull(auditLogs.branchId))
				: input.branchId
					? eq(auditLogs.branchId, input.branchId)
					: undefined,
			input.module ? eq(auditLogs.module, input.module) : undefined,
			action ? eq(auditLogs.action, action) : undefined,
			input.entityName ? eq(auditLogs.entityName, input.entityName) : undefined,
			input.userId ? eq(auditLogs.userId, input.userId) : undefined,
			input.dateFrom
				? gte(auditLogs.createdAt, new Date(`${input.dateFrom}T00:00:00.000Z`))
				: undefined,
			input.dateTo
				? lte(auditLogs.createdAt, new Date(`${input.dateTo}T23:59:59.999Z`))
				: undefined,
			search
				? or(
						ilike(auditLogs.activity, `%${search}%`),
						ilike(auditLogs.userName, `%${search}%`),
						ilike(auditLogs.entityId, `%${search}%`)
					)
				: undefined,
		].filter(Boolean)
		const rows = await this.db
			.select()
			.from(auditLogs)
			.where(and(...conditions))
			.orderBy(desc(auditLogs.createdAt), desc(auditLogs.id))
			.limit(input.limit ?? 100)
		return rows.map(row => ({
			id: row.id,
			companyId: row.companyId,
			branchId: row.branchId,
			userId: row.userId,
			userName: row.userName,
			action: row.action,
			module: row.module,
			entityName: row.entityName,
			entityId: row.entityId,
			activity: row.activity,
			oldValues: row.oldValues,
			newValues: row.newValues,
			createdAt: row.createdAt.toISOString(),
			sourceHref: accountingSourceHref(row.module, row.entityId),
		}))
	}
}
