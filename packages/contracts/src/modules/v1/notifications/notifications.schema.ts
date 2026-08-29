import { z } from "zod"

import { APP_ROLES } from "../../../app-roles.js"
import { ApprovalRoleSchema } from "../approval-sequence/approval-sequence.schema.js"

const NotificationAudienceValues = ["all", ...APP_ROLES] as const

export const NotificationAudienceSchema = z.enum(NotificationAudienceValues)

export const AppNotificationSchema = z.object({
	id: z.string(),
	title: z.string(),
	message: z.string(),
	createdAt: z.string(),
	audience: NotificationAudienceSchema,
	// Retained only to render historic records. New read state is per user.
	readByRoles: z.array(ApprovalRoleSchema).default([]),
	readByUserIds: z.array(z.string()).default([]),
	deepLink: z.string().optional(),
	context: z.record(z.string(), z.unknown()).optional(),
})

export const ListNotificationsSchema = z.object({})

export const MarkNotificationReadSchema = z.object({
	id: z.string().min(1),
})

export const MarkAllNotificationsReadSchema = z.object({})

export const NotificationsActionResultSchema = z.object({
	ok: z.boolean(),
})
