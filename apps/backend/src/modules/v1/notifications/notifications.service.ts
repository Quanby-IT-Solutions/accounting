import { Injectable } from "@nestjs/common"
import { and, eq, sql } from "drizzle-orm"

import { APP_ROLES, isAppRole } from "@repo/contracts"
import { createDBClient } from "@repo/db/client"
import { gamPageCollections, users } from "@repo/db/schema"

import { RealtimeService } from "@/common/realtime/realtime.service"
import {
	isPlatformAdministrator,
	requireCurrentActor,
	type CurrentActor,
} from "@/common/security/actor-policy"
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
			const readByUserIds = Array.isArray(row.readByUserIds)
				? row.readByUserIds.map(userId => String(userId).trim()).filter(Boolean)
				: []
			return {
				id: String(row.id ?? ""),
				title: String(row.title ?? ""),
				message: String(row.message ?? ""),
				createdAt: String(row.createdAt ?? new Date().toISOString()),
				audience,
				readByRoles,
				readByUserIds,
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

	private async saveCollection(notifications: NotificationOutput[], companyId?: string | null) {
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
			companyId: companyId ?? undefined,
		})
	}

	private async viewer(actorId: string) {
		return requireCurrentActor(actorId)
	}

	private isVisible(notification: NotificationOutput, viewer: CurrentActor) {
		const companyId = notification.context?.companyId
		if (
			typeof companyId === "string"
				? companyId !== viewer.companyId
				: !isPlatformAdministrator(viewer.id)
		)
			return false
		return notification.audience === "all" || notification.audience === viewer.role
	}

	async list(_input: ListInput, actorId: string): Promise<NotificationOutput[]> {
		const viewer = await this.viewer(actorId)
		const rows = await this.loadCollection()
		return rows.filter(row => this.isVisible(row, viewer))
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
			readByUserIds: [],
			deepLink: input.deepLink,
			context: input.context,
		}

		const rows = await this.loadCollection()
		await this.saveCollection(
			[notification, ...rows].slice(0, 500),
			typeof input.context?.companyId === "string" ? input.context.companyId : undefined
		)
		this.realtime.emitNotificationCreated(notification)
		return notification
	}

	async markRead(input: MarkReadInput, actorId: string): Promise<{ ok: boolean }> {
		const viewer = await this.viewer(actorId)
		const rows = await this.loadCollection()
		const updated = rows.map(row => {
			if (row.id !== input.id) return row
			if (!this.isVisible(row, viewer) || row.readByUserIds.includes(actorId)) return row
			return {
				...row,
				readByUserIds: [...row.readByUserIds, actorId],
			}
		})
		await this.saveCollection(updated, viewer.companyId)
		return { ok: true }
	}

	async markAllRead(_input: MarkAllReadInput, actorId: string): Promise<{ ok: boolean }> {
		const viewer = await this.viewer(actorId)
		const rows = await this.loadCollection()
		const updated = rows.map(row => {
			if (!this.isVisible(row, viewer) || row.readByUserIds.includes(actorId)) return row
			return {
				...row,
				readByUserIds: [...row.readByUserIds, actorId],
			}
		})
		await this.saveCollection(updated, viewer.companyId)
		return { ok: true }
	}
}
