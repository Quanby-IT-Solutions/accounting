import { oc } from "@orpc/contract"
import { z } from "zod"

import {
	AppNotificationSchema,
	ListNotificationsSchema,
	MarkAllNotificationsReadSchema,
	MarkNotificationReadSchema,
	NotificationsActionResultSchema,
} from "./notifications.schema.js"

export const notificationsContract = {
	list: oc
		.route({
			method: "GET",
			path: "/notifications",
			summary: "List notifications",
			tags: ["Notifications"],
		})
		.input(ListNotificationsSchema)
		.output(z.array(AppNotificationSchema)),

	markRead: oc
		.route({
			method: "PATCH",
			path: "/notifications/mark-read",
			summary: "Mark a notification as read for the authenticated user",
			tags: ["Notifications"],
		})
		.input(MarkNotificationReadSchema)
		.output(NotificationsActionResultSchema),

	markAllRead: oc
		.route({
			method: "PATCH",
			path: "/notifications/mark-all-read",
			summary: "Mark all visible notifications as read for the authenticated user",
			tags: ["Notifications"],
		})
		.input(MarkAllNotificationsReadSchema)
		.output(NotificationsActionResultSchema),
} as const

export type NotificationsContract = typeof notificationsContract
