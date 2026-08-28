import { Injectable } from "@nestjs/common"
import { and, eq, sql } from "drizzle-orm"

import { APP_ROLES, isAppRole } from "@repo/contracts"
import { createDBClient } from "@repo/db/client"
import { gamPageCollections } from "@repo/db/schema"

import { RealtimeService } from "@/common/realtime/realtime.service"
import type { V1Inputs, V1Outputs } from "@/config/contract-types"

type NotificationOutput = V1Outputs["notifications"]["list"][number]
type ListInput = V1Inputs["notifications"]["list"]
type MarkReadInput = V1Inputs["notifications"]["markRead"]
type MarkAllReadInput = V1Inputs["notifications"]["markAllRead"]
type NotificationAudience = NotificationOutput["audience"]
type NotificationReadRole = NotificationOutput["readByRoles"][number]

/**
 * Notifications are created by trusted server workflows only.  This is
 * intentionally not an API input: application users must never be able to
 * manufacture a notification or an audit trail record from the browser.
 */
export type SystemNotificationInput = {
	title: string
	message: string
	audience?: NotificationAudience
	deepLink?: string
	context?: Record<string, unknown>
	createdAt?: string
}

const MODULE_KEY = "system-notifications"
const COLLECTION_KEY = "items"

function isNotificationAudience(value: string): value is NotificationAudience {
	return value === "all" || APP_ROLES.includes(value as (typeof APP_ROLES)[number])
}

function isNotificationReadRole(value: string): value is NotificationReadRole {
	return isAppRole(value)
}

function normalizeNotifications(payload: unknown): NotificationOutput[] {
	if (!Array.isArray(payload)) return []

	return payload
		.filter((row): row is Record<string, unknown> => typeof row === "object" && row !== null)
		.map(row => {
			const audienceRaw = String(row.audience ?? "all").trim()
			const audience: NotificationAudience = isNotificationAudience(audienceRaw)
				? audienceRaw
				: "all"
			const readByRoles: NotificationReadRole[] = Array.isArray(row.readByRoles)
				? row.readByRoles.map(role => String(role)).filter(isNotificationReadRole)
				: []
			return {
				id: String(row.id ?? ""),
				title: String(row.title ?? ""),
				message: String(row.message ?? ""),
				createdAt: String(row.createdAt ?? new Date().toISOString()),
				audience,
				readByRoles,
				deepLink: typeof row.deepLink === "string" ? row.deepLink : undefined,
				context:
					typeof row.context === "object" && row.context !== null
						? (row.context as Record<string, unknown>)
						: undefined,
			}
		})
		.filter(notification => notification.id && notification.title && notification.message)
}

function createNotificationId() {
	return `notif-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`
}

@Injectable()
export class NotificationsService {
	private readonly db = createDBClient()

	constructor(private readonly realtime: RealtimeService) {}

	private async ensureStorage() {
		await this.db.execute(sql`
			CREATE TABLE IF NOT EXISTS gam_page_collections (
				module_key text NOT NULL,
				collection_key text NOT NULL,
				payload jsonb NOT NULL DEFAULT '[]'::jsonb,
				updated_by text,
				created_at timestamp NOT NULL DEFAULT now(),
				updated_at timestamp NOT NULL DEFAULT now(),
				CONSTRAINT gam_page_collections_pk PRIMARY KEY (module_key, collection_key)
			)
		`)
		await this.db.execute(sql`
			CREATE INDEX IF NOT EXISTS gam_page_collections_module_idx
			ON gam_page_collections (module_key)
		`)
		await this.db.execute(sql`
			CREATE INDEX IF NOT EXISTS gam_page_collections_updated_idx
			ON gam_page_collections (updated_at)
		`)
	}

	private async loadCollection() {
		await this.ensureStorage()
		const [collection] = await this.db
			.select({ payload: gamPageCollections.payload })
			.from(gamPageCollections)
			.where(
				and(
					eq(gamPageCollections.moduleKey, MODULE_KEY),
					eq(gamPageCollections.collectionKey, COLLECTION_KEY)
				)
			)
			.limit(1)
		return normalizeNotifications(collection?.payload)
	}

	private async saveCollection(notifications: NotificationOutput[]) {
		await this.ensureStorage()
		const now = new Date()
		await this.db
			.insert(gamPageCollections)
			.values({
				moduleKey: MODULE_KEY,
				collectionKey: COLLECTION_KEY,
				payload: notifications,
				updatedAt: now,
				createdAt: now,
			})
			.onConflictDoUpdate({
				target: [gamPageCollections.moduleKey, gamPageCollections.collectionKey],
				set: {
					payload: notifications,
					updatedAt: now,
				},
			})

		this.realtime.emitCollectionUpdated({
			moduleKey: MODULE_KEY,
			collectionKey: COLLECTION_KEY,
			updatedAt: now.toISOString(),
		})
	}

	async list(input: ListInput): Promise<NotificationOutput[]> {
		const role = input.role
		const rows = await this.loadCollection()
		if (!role) return rows
		return rows.filter(row => row.audience === "all" || row.audience === role)
	}

	async publishSystem(input: SystemNotificationInput): Promise<NotificationOutput> {
		const now = input.createdAt ?? new Date().toISOString()
		const notification: NotificationOutput = {
			id: createNotificationId(),
			title: input.title,
			message: input.message,
			createdAt: now,
			audience: input.audience ?? "all",
			readByRoles: [],
			deepLink: input.deepLink,
			context: input.context,
		}

		const rows = await this.loadCollection()
		await this.saveCollection([notification, ...rows].slice(0, 500))
		this.realtime.emitNotificationCreated(notification)
		return notification
	}

	async markRead(input: MarkReadInput): Promise<{ ok: boolean }> {
		const rows = await this.loadCollection()
		const updated = rows.map(row => {
			if (row.id !== input.id) return row
			if (row.readByRoles.includes(input.role)) return row
			return {
				...row,
				readByRoles: [...row.readByRoles, input.role],
			}
		})
		await this.saveCollection(updated)
		return { ok: true }
	}

	async markAllRead(input: MarkAllReadInput): Promise<{ ok: boolean }> {
		const rows = await this.loadCollection()
		const updated = rows.map(row => {
			const visible = row.audience === "all" || row.audience === input.role
			if (!visible || row.readByRoles.includes(input.role)) return row
			return {
				...row,
				readByRoles: [...row.readByRoles, input.role],
			}
		})
		await this.saveCollection(updated)
		return { ok: true }
	}
}
