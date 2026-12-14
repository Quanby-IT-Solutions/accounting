import { z } from "zod"

import { APP_ROLES } from "../../../app-roles.js"
import { UserRoleSchema } from "../users/users.schema.js"

export const SECURITY_EVENT_TYPES = [
	"seed_completed",
	"account_change",
	"account_deactivated",
	"account_deleted",
	"role_assignment_expired",
	"account_expired",
	"account_locked",
	"successful_login",
	"dormant_account_flagged",
	"role_changed",
	"permission_snapshot",
	"password_change",
	"failed_login",
	// ACC-5B: a user closed their own login; the records are kept.
	"account_deletion_requested",
] as const

export const SECURITY_REPORT_TYPES = [
	"account-change-history",
	"active-accounts",
	"deactivated-accounts",
	"deleted-accounts",
	"expired-role-assignments",
	"expired-accounts",
	"locked-accounts",
	"last-login-history",
	"dormant-accounts",
	"role-change-history",
	"roles-and-permissions",
	"failed-logins",
] as const

export const SecurityEventTypeSchema = z.enum(SECURITY_EVENT_TYPES)
export const SecurityReportTypeSchema = z.enum(SECURITY_REPORT_TYPES)
export const SecurityReportRoleSchema = z.enum(APP_ROLES)

const SecurityMetadataSchema = z.record(z.string(), z.unknown())

export const SecurityEventSchema = z.object({
	id: z.string(),
	eventType: SecurityEventTypeSchema,
	userId: z.string().nullable(),
	userName: z.string().nullable().optional(),
	email: z.string().nullable().optional(),
	role: UserRoleSchema.nullable().optional(),
	ipAddress: z.string().nullable(),
	terminalId: z.string().nullable(),
	occurredAt: z.string(),
	details: SecurityMetadataSchema,
})

export const ListSecurityEventsSchema = z.object({
	eventType: SecurityEventTypeSchema.optional(),
	userId: z.string().optional(),
	search: z.string().trim().optional(),
	dateFrom: z.string().datetime().optional(),
	dateTo: z.string().datetime().optional(),
})

export const SecurityReportRowSchema = z.object({
	id: z.string(),
	reportType: SecurityReportTypeSchema,
	userId: z.string().nullable().optional(),
	userName: z.string().nullable().optional(),
	email: z.string().nullable().optional(),
	role: UserRoleSchema.nullable().optional(),
	status: z.string().nullable().optional(),
	moduleKey: z.string().nullable().optional(),
	permissionLevel: z.string().nullable().optional(),
	source: z.string().nullable().optional(),
	occurredAt: z.string().nullable().optional(),
	description: z.string(),
	details: SecurityMetadataSchema.optional(),
})

export const ListSecurityReportsSchema = z.object({
	reportType: SecurityReportTypeSchema,
	search: z.string().trim().optional(),
	dateFrom: z.string().datetime().optional(),
	dateTo: z.string().datetime().optional(),
	role: SecurityReportRoleSchema.optional(),
	userId: z.string().optional(),
})
