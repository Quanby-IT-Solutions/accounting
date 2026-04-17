import { z } from "zod"

import { ApprovalRoleSchema } from "../approval-sequence/approval-sequence.schema.js"
import { APP_ROLES } from "../../../app-roles.js"

const NotificationAudienceValues = [
	"all",
	...APP_ROLES,
] as const

export const NotificationAudienceSchema = z.enum(NotificationAudienceValues)

export const AppNotificationSchema = z.object({
	id: z.string(),
	title: z.string(),
	message: z.string(),
	createdAt: z.string(),
	audience: NotificationAudienceSchema,
	readByRoles: z.array(ApprovalRoleSchema),
	deepLink: z.string().optional(),
	context: z.record(z.string(), z.unknown()).optional(),
})

export const ListNotificationsSchema = z.object({
	role: ApprovalRoleSchema.optional(),
})

export const PublishNotificationSchema = z.object({
	title: z.string().min(1),
	message: z.string().min(1),
	audience: NotificationAudienceSchema.default("all"),
	deepLink: z.string().optional(),
	context: z.record(z.string(), z.unknown()).optional(),
	createdAt: z.string().optional(),
})

export const MarkNotificationReadSchema = z.object({
	id: z.string().min(1),
	role: ApprovalRoleSchema,
})

export const MarkAllNotificationsReadSchema = z.object({
	role: ApprovalRoleSchema,
})

export const NotificationsActionResultSchema = z.object({
	ok: z.boolean(),
})
