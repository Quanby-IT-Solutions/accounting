import { Injectable } from "@nestjs/common"
import { Cron, CronExpression } from "@nestjs/schedule"
import { desc, eq, inArray } from "drizzle-orm"

import {
	APP_ROLE_LABELS,
	APP_ROLES,
	ROLE_CAPABILITY_MAP,
	type AppCapability,
} from "@repo/contracts"
import { recordAuditEvent } from "@repo/db/audit-log"
import { createDBClient } from "@repo/db/client"
import { securityEvents, users } from "@repo/db/schema"

import { RealtimeService } from "@/common/realtime/realtime.service"
import { backgroundJobsEnabled } from "@/common/scheduling/background-jobs"
import type { V1Inputs, V1Outputs } from "@/config/contract-types"

import { NotificationsService } from "../notifications/notifications.service"

const DORMANT_ACCOUNT_DAYS = 90
const DAY_IN_MS = 24 * 60 * 60 * 1000

type SecurityEventRecord = typeof securityEvents.$inferSelect
type UserRecord = typeof users.$inferSelect
type ListEventsInput = V1Inputs["securityEvents"]["list"]
type ListReportsInput = V1Inputs["securityEvents"]["securityReports"]
type SecurityEventOutput = V1Outputs["securityEvents"]["list"][number]
type SecurityReportRow = V1Outputs["securityEvents"]["securityReports"][number]
type SecurityEventType = SecurityEventOutput["eventType"]
type SecurityReportType = SecurityReportRow["reportType"]

function toIsoString(value: Date | string | null | undefined) {
	if (!value) return null
	const date = value instanceof Date ? value : new Date(value)
	return Number.isNaN(date.getTime()) ? null : date.toISOString()
}

function parseOptionalDate(value: string | undefined) {
	if (!value) return null
	const date = new Date(value)
	return Number.isNaN(date.getTime()) ? null : date
}

function matchesSearch(search: string | undefined, ...values: Array<string | null | undefined>) {
	if (!search) return true
	const normalizedSearch = search.trim().toLowerCase()
	if (!normalizedSearch) return true
	return values.some(value => value?.toLowerCase().includes(normalizedSearch))
}

function isWithinDateRange(
	value: Date | string | null | undefined,
	dateFrom?: string,
	dateTo?: string
) {
	const isoValue = toIsoString(value)
	if (!isoValue) return !dateFrom && !dateTo
	const current = new Date(isoValue)
	const from = parseOptionalDate(dateFrom)
	const to = parseOptionalDate(dateTo)
	if (from && current < from) return false
	if (to && current > to) return false
	return true
}

function serializeDetails(details: Record<string, unknown> | undefined) {
	return JSON.parse(JSON.stringify(details ?? {})) as Record<string, unknown>
}

function getPermissionLevel(capability: AppCapability | "*") {
	if (capability === "*") return "Full Control"
	if (
		capability.startsWith("reports.") ||
		capability === "workspace.dashboard" ||
		capability === "workspace.shared_suppliers"
	) {
		return "Read"
	}
	if (
		capability.startsWith("admin.") ||
		capability.includes("user-access-and-management") ||
		capability.includes("system-configurability") ||
		capability.includes("integration-capabilities") ||
		capability.includes("security-and-audit-trail")
	) {
		return "Manage"
	}
	if (capability.startsWith("workflow.") || capability.includes("workflow-task-management")) {
		return "Approve"
	}
	return "Operate"
}

@Injectable()
export class SecurityEventsService {
	private readonly db = createDBClient()

	constructor(
		private readonly notificationsService: NotificationsService,
		private readonly realtime: RealtimeService
	) {}

	async log(
		eventType: SecurityEventType,
		userId?: string | null,
		ipAddress?: string | null,
		terminalId?: string | null,
		details?: Record<string, unknown>
	) {
		const [created] = await this.db
			.insert(securityEvents)
			.values({
				userId: userId ?? null,
				eventType,
				ipAddress: ipAddress ?? null,
				terminalId: terminalId ?? null,
				details: serializeDetails(details),
				occurredAt: new Date(),
			})
			.returning()

		await this.mirrorAccessAudit(eventType, userId, ipAddress, details)
		return created
	}

	private async mirrorAccessAudit(
		eventType: string,
		subjectId: string | null | undefined,
		ipAddress: string | null | undefined,
		details: Record<string, unknown> | undefined
	) {
		const changedFields = Array.isArray(details?.changedFields)
			? details.changedFields.map(value => String(value))
			: []
		const permissionChange = changedFields.includes("allowedRoutes")
		if (eventType !== "role_changed" && !permissionChange) return
		try {
			const actorId = typeof details?.actorId === "string" ? details.actorId : (subjectId ?? null)
			const [actor] = actorId
				? await this.db
						.select({
							companyId: users.companyId,
							name: users.name,
							role: users.role,
							branchId: users.branchId,
						})
						.from(users)
						.where(eq(users.id, actorId))
						.limit(1)
				: []
			await recordAuditEvent(this.db, {
				companyId: actor?.companyId ?? null,
				branchId: actor?.branchId ?? null,
				userId: actorId,
				userName: actor?.name ?? null,
				actorRole: actor?.role ?? null,
				action: "update",
				module: "user-access",
				entityName: eventType === "role_changed" ? "user_role" : "user_permission",
				entityId: subjectId ?? actorId,
				activity:
					eventType === "role_changed"
						? `Changed role from ${String(details?.oldRole ?? "unknown")} to ${String(details?.newRole ?? "unknown")}`
						: "Updated user permissions",
				oldValues: eventType === "role_changed" ? { role: details?.oldRole ?? null } : null,
				newValues:
					eventType === "role_changed" ? { role: details?.newRole ?? null } : { changedFields },
				ipAddress: ipAddress ?? null,
			})
		} catch (error) {
			console.error(
				"[audit] role or permission change was not recorded",
				error instanceof Error ? error.message : "unknown"
			)
		}
	}

	async list(input: ListEventsInput): Promise<SecurityEventOutput[]> {
		const events = await this.db
			.select()
			.from(securityEvents)
			.orderBy(desc(securityEvents.occurredAt))
		const userMap = await this.getUserMap(
			events.map(event => event.userId).filter(Boolean) as string[]
		)

		return events
			.map(event => this.toEventOutput(event, userMap))
			.filter(event => {
				if (input.eventType && event.eventType !== input.eventType) return false
				if (input.userId && event.userId !== input.userId) return false
				if (!isWithinDateRange(event.occurredAt, input.dateFrom, input.dateTo)) return false
				return matchesSearch(
					input.search,
					event.eventType,
					event.userName,
					event.email,
					event.ipAddress,
					event.terminalId,
					JSON.stringify(event.details)
				)
			})
	}

	async listSecurityReports(input: ListReportsInput): Promise<SecurityReportRow[]> {
		switch (input.reportType) {
			case "account-change-history":
				return this.filterReportRows(await this.buildAccountChangeHistoryReport(), input)
			case "active-accounts":
				return this.filterReportRows(await this.buildActiveAccountsReport(), input)
			case "deactivated-accounts":
				return this.filterReportRows(await this.buildDeactivatedAccountsReport(), input)
			case "deleted-accounts":
				return this.filterReportRows(await this.buildDeletedAccountsReport(), input)
			case "expired-role-assignments":
				return this.filterReportRows(await this.buildExpiredRoleAssignmentsReport(), input)
			case "expired-accounts":
				return this.filterReportRows(await this.buildExpiredAccountsReport(), input)
			case "locked-accounts":
				return this.filterReportRows(await this.buildLockedAccountsReport(), input)
			case "last-login-history":
				return this.filterReportRows(await this.buildLastLoginHistoryReport(), input)
			case "dormant-accounts":
				return this.filterReportRows(await this.buildDormantAccountsReport(), input)
			case "role-change-history":
				return this.filterReportRows(await this.buildRoleChangeHistoryReport(), input)
			case "roles-and-permissions":
				return this.filterReportRows(await this.buildRolesAndPermissionsReport(), input)
			case "failed-logins":
				return this.filterReportRows(await this.buildFailedLoginReport(), input)
			default:
				return []
		}
	}

	@Cron(CronExpression.EVERY_DAY_AT_1AM)
	async reviewDormantAccounts() {
		if (!backgroundJobsEnabled()) return { flaggedCount: 0, skipped: true }
		const now = new Date()
		const threshold = new Date(now.getTime() - DORMANT_ACCOUNT_DAYS * DAY_IN_MS)
		const allUsers = await this.db.select().from(users)
		const dormantUsers = allUsers.filter(user => {
			if (user.isSuspended || user.dormantFlaggedAt) return false
			if (user.lastLoginAt) return user.lastLoginAt < threshold
			return user.createdAt < threshold
		})

		if (dormantUsers.length === 0) {
			return { flaggedCount: 0 }
		}

		for (const user of dormantUsers) {
			await this.db
				.update(users)
				.set({
					isSuspended: true,
					dormantFlaggedAt: now,
					updatedAt: now,
				})
				.where(eq(users.id, user.id))

			if (user.companyId) {
				this.realtime.emitCollectionUpdated({
					moduleKey: "users",
					collectionKey: "*",
					companyId: user.companyId,
					updatedAt: now.toISOString(),
				})
			}

			await this.log("dormant_account_flagged", user.id, null, null, {
				userName: user.name,
				email: user.email,
				role: user.role,
				thresholdDate: threshold.toISOString(),
				reason: "Inactive for 90 days or more",
			})
		}

		await this.notificationsService.publishSystem({
			title: "Dormant accounts flagged",
			message: `${dormantUsers.length} dormant account(s) were automatically flagged and suspended for review.`,
			audience: "super_administrator",
			deepLink: "/accounting/user-management",
			context: {
				dormantUserIds: dormantUsers.map(user => user.id),
				flaggedAt: now.toISOString(),
			},
		})

		return { flaggedCount: dormantUsers.length }
	}

	private async getUserMap(userIds: string[]) {
		if (userIds.length === 0) return new Map<string, UserRecord>()
		const uniqueIds = Array.from(new Set(userIds))
		const rows = await this.db.select().from(users).where(inArray(users.id, uniqueIds))
		return new Map(rows.map(user => [user.id, user]))
	}

	private toEventOutput(
		event: SecurityEventRecord,
		userMap: Map<string, UserRecord>
	): SecurityEventOutput {
		const user = event.userId ? userMap.get(event.userId) : null
		const details = serializeDetails(event.details)
		return {
			id: String(event.id),
			eventType: event.eventType as SecurityEventType,
			userId: event.userId ?? null,
			userName:
				user?.name ?? (typeof details.userName === "string" ? details.userName : null) ?? null,
			email: user?.email ?? (typeof details.email === "string" ? details.email : null) ?? null,
			role: (user?.role ??
				(typeof details.role === "string" ? details.role : null) ??
				null) as SecurityEventOutput["role"],
			ipAddress: event.ipAddress ?? null,
			terminalId: event.terminalId ?? null,
			occurredAt: event.occurredAt.toISOString(),
			details,
		}
	}

	private createReportRow(
		reportType: SecurityReportType,
		params: Omit<SecurityReportRow, "reportType">
	): SecurityReportRow {
		return {
			reportType,
			...params,
		}
	}

	private async buildAccountChangeHistoryReport() {
		const events = await this.loadEventsByTypes([
			"account_change",
			"password_change",
			"role_changed",
		])
		return events.map(event =>
			this.createReportRow("account-change-history", {
				id: `account-change-${event.id}`,
				userId: event.userId,
				userName: event.userName,
				email: event.email,
				role: event.role ?? null,
				status: event.eventType === "password_change" ? "Password Changed" : "Updated",
				source: event.eventType,
				occurredAt: event.occurredAt,
				description: this.describeEvent(event),
				details: event.details,
			})
		)
	}

	private async buildActiveAccountsReport() {
		const allUsers = await this.db.select().from(users).orderBy(desc(users.updatedAt))
		return allUsers
			.filter(user => !user.isSuspended)
			.map(user =>
				this.createReportRow("active-accounts", {
					id: `active-${user.id}`,
					userId: user.id,
					userName: user.name,
					email: user.email,
					role: user.role as SecurityReportRow["role"],
					status: "Active",
					source: "users",
					occurredAt: toIsoString(user.updatedAt),
					description: `${user.name} is an active account.`,
					details: {
						lastLoginAt: toIsoString(user.lastLoginAt),
						mustChangePassword: user.mustChangePassword,
					},
				})
			)
	}

	private async buildDeactivatedAccountsReport() {
		const allUsers = await this.db.select().from(users).orderBy(desc(users.updatedAt))
		return allUsers
			.filter(user => user.isSuspended)
			.map(user =>
				this.createReportRow("deactivated-accounts", {
					id: `deactivated-${user.id}`,
					userId: user.id,
					userName: user.name,
					email: user.email,
					role: user.role as SecurityReportRow["role"],
					status: "Deactivated",
					source: user.dormantFlaggedAt ? "dormant-policy" : "users",
					occurredAt: toIsoString(user.updatedAt),
					description: `${user.name} is currently deactivated.`,
					details: {
						dormantFlaggedAt: toIsoString(user.dormantFlaggedAt),
						lockedAt: toIsoString(user.lockedAt),
					},
				})
			)
	}

	private async buildDeletedAccountsReport() {
		const events = await this.loadEventsByTypes(["account_deleted"])
		return events.map(event =>
			this.createReportRow("deleted-accounts", {
				id: `deleted-${event.id}`,
				userId: event.userId,
				userName: event.userName,
				email: event.email,
				role: event.role ?? null,
				status: "Deleted",
				source: event.eventType,
				occurredAt: event.occurredAt,
				description: this.describeEvent(event),
				details: event.details,
			})
		)
	}

	private async buildExpiredRoleAssignmentsReport() {
		const events = await this.loadEventsByTypes(["role_assignment_expired"])
		return events.map(event =>
			this.createReportRow("expired-role-assignments", {
				id: `expired-role-${event.id}`,
				userId: event.userId,
				userName: event.userName,
				email: event.email,
				role: event.role ?? null,
				status: "Expired",
				source: event.eventType,
				occurredAt: event.occurredAt,
				description: this.describeEvent(event),
				details: event.details,
			})
		)
	}

	private async buildExpiredAccountsReport() {
		// Password expiration is no longer a product policy. Retain any historic
		// account_expired audit events for traceability, but do not manufacture new
		// expired-account findings from user records.
		const eventRows = await this.loadEventsByTypes(["account_expired"])
		const eventReportRows = eventRows.map(event =>
			this.createReportRow("expired-accounts", {
				id: `expired-account-event-${event.id}`,
				userId: event.userId,
				userName: event.userName,
				email: event.email,
				role: event.role ?? null,
				status: "Expired",
				source: event.eventType,
				occurredAt: event.occurredAt,
				description: this.describeEvent(event),
				details: event.details,
			})
		)
		return eventReportRows
	}

	private async buildLockedAccountsReport() {
		const allUsers = await this.db.select().from(users).orderBy(desc(users.lockedAt))
		return allUsers
			.filter(user => Boolean(user.lockedAt))
			.map(user =>
				this.createReportRow("locked-accounts", {
					id: `locked-${user.id}`,
					userId: user.id,
					userName: user.name,
					email: user.email,
					role: user.role as SecurityReportRow["role"],
					status: "Locked",
					source: "users",
					occurredAt: toIsoString(user.lockedAt),
					description: `${user.name} is currently locked after failed login attempts.`,
					details: {
						failedLoginCount: user.failedLoginCount,
						lockedAt: toIsoString(user.lockedAt),
					},
				})
			)
	}

	private async buildLastLoginHistoryReport() {
		const events = await this.loadEventsByTypes(["successful_login"])
		return events.map(event =>
			this.createReportRow("last-login-history", {
				id: `login-${event.id}`,
				userId: event.userId,
				userName: event.userName,
				email: event.email,
				role: event.role ?? null,
				status: "Successful Login",
				source: event.eventType,
				occurredAt: event.occurredAt,
				description: this.describeEvent(event),
				details: event.details,
			})
		)
	}

	private async buildDormantAccountsReport() {
		const allUsers = await this.db.select().from(users).orderBy(desc(users.dormantFlaggedAt))
		return allUsers
			.filter(user => Boolean(user.dormantFlaggedAt))
			.map(user =>
				this.createReportRow("dormant-accounts", {
					id: `dormant-${user.id}`,
					userId: user.id,
					userName: user.name,
					email: user.email,
					role: user.role as SecurityReportRow["role"],
					status: "Dormant",
					source: "dormant-policy",
					occurredAt: toIsoString(user.dormantFlaggedAt),
					description: `${user.name} has been flagged as a dormant account.`,
					details: {
						lastLoginAt: toIsoString(user.lastLoginAt),
						dormantFlaggedAt: toIsoString(user.dormantFlaggedAt),
					},
				})
			)
	}

	private async buildRoleChangeHistoryReport() {
		const events = await this.loadEventsByTypes(["role_changed"])
		return events.map(event =>
			this.createReportRow("role-change-history", {
				id: `role-change-${event.id}`,
				userId: event.userId,
				userName: event.userName,
				email: event.email,
				role: event.role ?? null,
				status: "Role Changed",
				source: event.eventType,
				occurredAt: event.occurredAt,
				description: this.describeEvent(event),
				details: event.details,
			})
		)
	}

	private async buildRolesAndPermissionsReport() {
		const rows: SecurityReportRow[] = []

		for (const role of APP_ROLES) {
			rows.push(
				this.createReportRow("roles-and-permissions", {
					id: `permissions-${role}-all`,
					role,
					moduleKey: "*",
					permissionLevel: getPermissionLevel("*"),
					status: "Assigned",
					source: "role-capability-map",
					occurredAt: null,
					description: `${APP_ROLE_LABELS[role]} has full control across all modules and capabilities.`,
					details: {
						roleLabel: APP_ROLE_LABELS[role],
						capabilities: "all",
					},
				})
			)

			for (const capability of ROLE_CAPABILITY_MAP[role]) {
				rows.push(
					this.createReportRow("roles-and-permissions", {
						id: `permissions-${role}-${capability}`,
						role,
						moduleKey: capability,
						permissionLevel: getPermissionLevel(capability),
						status: "Assigned",
						source: "role-capability-map",
						occurredAt: null,
						description: `${APP_ROLE_LABELS[role]} is assigned ${capability}.`,
						details: {
							roleLabel: APP_ROLE_LABELS[role],
							capability,
						},
					})
				)
			}
		}

		return rows
	}

	private async buildFailedLoginReport() {
		const events = await this.loadEventsByTypes(["failed_login"])
		return events.map(event =>
			this.createReportRow("failed-logins", {
				id: `failed-login-${event.id}`,
				userId: event.userId,
				userName: event.userName,
				email: event.email,
				role: event.role ?? null,
				status: "Failed Login",
				source: event.eventType,
				occurredAt: event.occurredAt,
				description: this.describeEvent(event),
				details: event.details,
			})
		)
	}

	private async loadEventsByTypes(eventTypes: SecurityEventType[]) {
		const rows = await this.db
			.select()
			.from(securityEvents)
			.orderBy(desc(securityEvents.occurredAt))
		const filteredRows = rows.filter(row => eventTypes.includes(row.eventType as SecurityEventType))
		const userMap = await this.getUserMap(
			filteredRows.map(row => row.userId).filter(Boolean) as string[]
		)
		return filteredRows.map(row => this.toEventOutput(row, userMap))
	}

	private filterReportRows(rows: SecurityReportRow[], input: ListReportsInput) {
		return rows.filter(row => {
			if (row.reportType !== input.reportType) return false
			if (input.role && row.role !== input.role) return false
			if (input.userId && row.userId !== input.userId) return false
			if (!isWithinDateRange(row.occurredAt, input.dateFrom, input.dateTo)) return false
			return matchesSearch(
				input.search,
				row.userName,
				row.email,
				row.status,
				row.moduleKey,
				row.source,
				row.description,
				JSON.stringify(row.details ?? {})
			)
		})
	}

	private describeEvent(event: SecurityEventOutput) {
		const details = event.details
		switch (event.eventType) {
			case "account_change": {
				const action = typeof details.action === "string" ? details.action : "updated"
				return `${event.userName ?? event.email ?? "An account"} was ${action}.`
			}
			case "account_deactivated":
				return `${event.userName ?? event.email ?? "An account"} was deactivated.`
			case "account_deleted":
				return `${event.userName ?? event.email ?? "An account"} was deleted.`
			case "role_assignment_expired":
				return `${event.userName ?? event.email ?? "An account"} has an expired role assignment.`
			case "account_expired":
				return `${event.userName ?? event.email ?? "An account"} has expired.`
			case "account_locked":
				return `${event.userName ?? event.email ?? "An account"} was locked after repeated failed logins.`
			case "successful_login":
				return `${event.userName ?? event.email ?? "A user"} signed in successfully.`
			case "dormant_account_flagged":
				return `${event.userName ?? event.email ?? "An account"} was flagged as dormant.`
			case "role_changed":
				return `${event.userName ?? event.email ?? "An account"} changed role.`
			case "permission_snapshot":
				return `${event.userName ?? event.email ?? "A role snapshot"} permissions were captured.`
			case "password_change":
				return `${event.userName ?? event.email ?? "An account"} changed password.`
			case "failed_login":
				return `${event.userName ?? event.email ?? "An account"} had a failed login attempt.`
			// ACC-5B: the login is suspended; the account and its records are kept.
			case "account_deletion_requested":
				return `${event.userName ?? event.email ?? "An account"} requested account deletion.`
			default:
				return `${event.eventType} event`
		}
	}
}
