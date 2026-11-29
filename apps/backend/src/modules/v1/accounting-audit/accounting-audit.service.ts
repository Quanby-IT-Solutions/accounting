import { BadRequestException, Injectable, NotFoundException } from "@nestjs/common"
import { and, desc, eq, gte, ilike, isNull, lte, or, sql } from "drizzle-orm"

import { createDBClient } from "@repo/db/client"
import { auditLogs, users } from "@repo/db/schema"

import { getWorkspaceActor } from "@/common/security/workspace-context"
import type { V1Inputs, V1Outputs } from "@/config/contract-types"

import { escapeCsvCell, findAuditReference, maskAuditValues } from "./accounting-audit-format"
import { accountingSourceHref } from "./accounting-audit.rules"
import { resolveAuditBranchScope, seesEntireWorkspaceAudit } from "./accounting-audit.scope"

type ListInput = NonNullable<V1Inputs["accountingAudit"]["list"]>
type ExportInput = V1Inputs["accountingAudit"]["export"]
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

function startOfManilaDate(value: string) {
	return new Date(`${value}T00:00:00.000+08:00`)
}

function endOfManilaDate(value: string) {
	return new Date(`${value}T23:59:59.999+08:00`)
}

function safeJson(values: Record<string, unknown> | null) {
	return values ? JSON.stringify(values) : ""
}

@Injectable()
export class AccountingAuditService {
	private readonly db = createDBClient()

	async list(input: ListInput, actorId: string): Promise<EventOutput[]> {
		return this.query(input, actorId)
	}

	async get(id: number, actorId: string): Promise<EventOutput> {
		const events = await this.query({ limit: 1 }, actorId, eq(auditLogs.id, id))
		const event = events[0]
		if (!event) throw new NotFoundException("Audit event not found in the authenticated workspace.")
		return event
	}

	async export(input: ExportInput, actorId: string) {
		const events = await this.query(input, actorId)
		const generatedAt = new Date().toISOString()
		const filters = Object.fromEntries(
			Object.entries(input).filter(([, value]) => value !== undefined && value !== "")
		)
		const rows = [
			["AUDIT TRAIL EXPORT"],
			["Generated at (UTC)", generatedAt],
			["Timezone", "Asia/Manila"],
			["Filters", JSON.stringify(filters)],
			["Record count", String(events.length)],
			[],
			[
				"Date/time (Asia/Manila)",
				"User name",
				"User ID",
				"Role",
				"Module",
				"Entity type",
				"Entity ID",
				"Source/reference",
				"Action",
				"Activity",
				"Branch ID",
				"Terminal ID",
				"IP address",
				"Before values (masked)",
				"After values (masked)",
			],
			...events.map(event => [
				new Intl.DateTimeFormat("en-PH", {
					dateStyle: "medium",
					timeStyle: "medium",
					timeZone: "Asia/Manila",
				}).format(new Date(event.createdAt)),
				event.userName ?? "System",
				event.userId ?? "",
				event.userRole ?? "",
				event.module,
				event.entityName,
				event.entityId ?? "",
				event.reference ?? "",
				event.action,
				event.activity,
				event.branchId ?? "",
				event.terminalId ?? "",
				event.ipAddress ?? "",
				safeJson(event.oldValues),
				safeJson(event.newValues),
			]),
		].map(row => row.map(escapeCsvCell).join(","))
		const workspace = await this.workspace(actorId)
		const [record] = await this.db
			.insert(auditLogs)
			.values({
				companyId: workspace.companyId,
				branchId: workspace.branchId,
				userId: actorId,
				userName: workspace.userName,
				action: "export",
				module: "accounting_audit",
				entityName: "audit_trail_export",
				activity: `Exported ${events.length} immutable audit-trail event(s) as CSV`,
				newValues: { filters, recordCount: events.length, generatedAt, format: "csv" },
			})
			.returning({ id: auditLogs.id })
		if (!record) throw new BadRequestException("Unable to record audit export evidence.")
		return {
			fileName: `audit-trail-${generatedAt.slice(0, 10)}.csv`,
			content: `\uFEFF${rows.join("\r\n")}\r\n`,
			mimeType: "text/csv;charset=utf-8" as const,
			generatedAt,
			recordCount: events.length,
		}
	}

	async recordOutput(
		input: V1Inputs["accountingAudit"]["recordOutput"],
		actorId: string
	): Promise<{ id: number }> {
		const workspace = await this.workspace(actorId)
		const [record] = await this.db
			.insert(auditLogs)
			.values({
				companyId: workspace.companyId,
				branchId: workspace.branchId,
				userId: actorId,
				userName: workspace.userName,
				action: "export",
				module: "accounting_audit",
				entityName: "audit_trail_output",
				activity: `${input.format === "pdf" ? "Saved PDF" : "Printed"} evidence for ${input.recordCount} immutable audit-trail event(s)`,
				newValues: { filters: input.filters, recordCount: input.recordCount, format: input.format },
			})
			.returning({ id: auditLogs.id })
		if (!record) throw new BadRequestException("Unable to record audit output evidence.")
		return record
	}

	private async query(
		input: ListInput | ExportInput,
		actorId: string,
		extraCondition?: ReturnType<typeof eq>
	): Promise<EventOutput[]> {
		const workspace = await this.workspace(actorId)
		const branchScope = resolveAuditBranchScope(workspace, input.branchId)
		if (
			!seesEntireWorkspaceAudit(workspace) &&
			workspace.branchId &&
			input.branchId &&
			input.branchId !== workspace.branchId
		) {
			throw new BadRequestException("The selected branch is outside the authenticated workspace.")
		}
		const search = input.search?.trim()
		const reference = input.reference?.trim()
		const action =
			input.action && ACTIONS.has(input.action)
				? (input.action as (typeof auditLogs.action.enumValues)[number])
				: null
		const conditions = [
			eq(auditLogs.companyId, workspace.companyId),
			branchScope.branchId
				? branchScope.includeUnassignedBranch
					? or(eq(auditLogs.branchId, branchScope.branchId), isNull(auditLogs.branchId))
					: eq(auditLogs.branchId, branchScope.branchId)
				: undefined,
			input.module ? eq(auditLogs.module, input.module) : undefined,
			action ? eq(auditLogs.action, action) : undefined,
			input.entityName ? eq(auditLogs.entityName, input.entityName) : undefined,
			input.userId ? eq(auditLogs.userId, input.userId) : undefined,
			input.role ? eq(users.role, input.role as "super_administrator") : undefined,
			input.terminalId ? eq(auditLogs.terminalId, input.terminalId) : undefined,
			input.dateFrom ? gte(auditLogs.createdAt, startOfManilaDate(input.dateFrom)) : undefined,
			input.dateTo ? lte(auditLogs.createdAt, endOfManilaDate(input.dateTo)) : undefined,
			search
				? or(
						ilike(auditLogs.activity, `%${search}%`),
						ilike(auditLogs.userName, `%${search}%`),
						ilike(auditLogs.entityId, `%${search}%`),
						sql`${auditLogs.newValues}::text ILIKE ${`%${search}%`}`,
						sql`${auditLogs.oldValues}::text ILIKE ${`%${search}%`}`
					)
				: undefined,
			reference
				? or(
						ilike(auditLogs.activity, `%${reference}%`),
						sql`${auditLogs.newValues}::text ILIKE ${`%${reference}%`}`,
						sql`${auditLogs.oldValues}::text ILIKE ${`%${reference}%`}`
					)
				: undefined,
			extraCondition,
		].filter(Boolean)
		const rows = await this.db
			.select({ event: auditLogs, userRole: users.role })
			.from(auditLogs)
			.leftJoin(users, eq(auditLogs.userId, users.id))
			.where(and(...conditions))
			.orderBy(desc(auditLogs.createdAt), desc(auditLogs.id))
			.limit(input.limit ?? 100)
		return rows.map(({ event, userRole }) => {
			const oldValues = maskAuditValues(event.oldValues)
			const newValues = maskAuditValues(event.newValues)
			const reference = findAuditReference(event.newValues, event.oldValues)
			return {
				id: event.id,
				companyId: event.companyId,
				branchId: event.branchId,
				userId: event.userId,
				userName: event.userName,
				userRole: userRole ?? null,
				action: event.action,
				module: event.module,
				entityName: event.entityName,
				entityId: event.entityId,
				activity: event.activity,
				oldValues,
				newValues,
				ipAddress: event.ipAddress,
				userAgent: event.userAgent,
				terminalId: event.terminalId,
				reference,
				createdAt: event.createdAt.toISOString(),
				sourceHref: accountingSourceHref(event.module, event.entityId),
			}
		})
	}

	private async workspace(actorId: string): Promise<{
		companyId: string
		branchId: number | null
		userName: string | null
		role: string
		isAdmin: boolean
	}> {
		const scoped = getWorkspaceActor(actorId)
		if (scoped?.companyId)
			return {
				companyId: scoped.companyId,
				branchId: scoped.branchId ?? null,
				userName: scoped.name,
				role: scoped.role,
				isAdmin: scoped.isAdmin,
			}
		const [actor] = await this.db
			.select({
				companyId: users.companyId,
				branchId: users.branchId,
				userName: users.name,
				role: users.role,
				isAdmin: users.isAdmin,
			})
			.from(users)
			.where(eq(users.id, actorId))
			.limit(1)
		if (!actor?.companyId) {
			throw new BadRequestException(
				"The authenticated user is not assigned to a company workspace."
			)
		}
		return {
			companyId: actor.companyId,
			branchId: actor.branchId,
			userName: actor.userName,
			role: actor.role,
			isAdmin: actor.isAdmin,
		}
	}
}
