import { BadRequestException, Injectable } from "@nestjs/common"
import { and, eq, sql } from "drizzle-orm"

import { APP_ROLES, isAppRole, toAppRole } from "@repo/contracts"
import { createDBClient, type DBClient } from "@repo/db/client"
import { gamPageCollections, users } from "@repo/db/schema"

import { RealtimeService } from "@/common/realtime/realtime.service"
import {
	isPlatformAdministrator,
	requireCompanyActor,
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
 * Trusted server workflows may supply delivery context directly. Browser
 * workflow notifications use publishWorkflow, which validates their content
 * and binds ownership to the current authenticated company.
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

function workflowText(value: unknown, label: string, maxLength: number) {
	if (typeof value !== "string" || !value.trim() || value.trim().length > maxLength) {
		throw new BadRequestException(`${label} must contain 1 to ${maxLength} characters`)
	}
	return value.trim()
}

function workflowContext(value: unknown): Record<string, unknown> {
	if (value === undefined) return {}
	if (!value || typeof value !== "object" || Object.getPrototypeOf(value) !== Object.prototype) {
		throw new BadRequestException("Notification context must be an object")
	}
	function check(item: unknown, depth: number): void {
		if (depth > 4) throw new BadRequestException("Notification context is nested too deeply")
		if (item === null || typeof item === "boolean") return
		if (typeof item === "string" && item.length <= 1000) return
		if (typeof item === "number" && Number.isFinite(item)) return
		if (Array.isArray(item)) {
			if (item.length > 100)
				throw new BadRequestException("Notification context has too many values")
			for (const child of item) check(child, depth + 1)
			return
		}
		if (!item || typeof item !== "object" || Object.getPrototypeOf(item) !== Object.prototype) {
			throw new BadRequestException("Invalid notification context value")
		}
		const entries = Object.entries(item)
		if (entries.length > 32)
			throw new BadRequestException("Notification context has too many fields")
		for (const [key, child] of entries) {
			if (["__proto__", "prototype", "constructor"].includes(key) || key.length > 100) {
				throw new BadRequestException("Invalid notification context property")
			}
			check(child, depth + 1)
		}
	}
	check(value, 0)
	if (Buffer.byteLength(JSON.stringify(value), "utf8") > 8000) {
		throw new BadRequestException("Notification context exceeds the size limit")
	}
	const identityKeys = new Set([
		"companyId",
		"actorId",
		"userId",
		"createdById",
		"role",
		"audience",
		"readByUserIds",
		"readByRoles",
	])
	return Object.fromEntries(Object.entries(value).filter(([key]) => !identityKeys.has(key)))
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

	private async loadCollection(db: Pick<DBClient, "select"> = this.db) {
		if (db === this.db) await this.ensureStorage()
		const [collection] = await db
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

	private async saveCollection(
		notifications: NotificationOutput[],
		db: Pick<DBClient, "insert">,
		now: Date
	) {
		await db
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
	}

	private async updateCollection(
		update: (rows: NotificationOutput[]) => NotificationOutput[],
		companyId?: string | null
	) {
		await this.ensureStorage()
		const now = await this.db.transaction(async tx => {
			// All company notifications share one legacy JSON row. Lock its key
			// before the read, including when that row has not been created yet.
			const lockKey = `${MODULE_KEY}:${COLLECTION_KEY}`
			await tx.execute(sql`SELECT pg_advisory_xact_lock(hashtextextended(${lockKey}, 0))`)
			const rows = await this.loadCollection(tx)
			const updatedAt = new Date()
			await this.saveCollection(update(rows), tx, updatedAt)
			return updatedAt
		})
		// Publish only after commit so other sessions can read the new version.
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

		await this.updateCollection(
			rows => [notification, ...rows].slice(0, 500),
			typeof input.context?.companyId === "string" ? input.context.companyId : undefined
		)
		this.realtime.emitNotificationCreated(notification)
		return notification
	}

	async publishWorkflow(input: unknown, actorId: string): Promise<NotificationOutput> {
		const actor = await requireCompanyActor(actorId)
		if (!input || typeof input !== "object" || Array.isArray(input)) {
			throw new BadRequestException("A workflow notification is required")
		}
		const body = input as Record<string, unknown>
		const title = workflowText(body.title, "Notification title", 160)
		const message = workflowText(body.message, "Notification message", 2000)
		const requestedAudience = body.audience ?? "all"
		const audience = requestedAudience === "all" ? "all" : toAppRole(requestedAudience)
		if (!audience || !isNotificationAudience(audience)) {
			throw new BadRequestException("Invalid notification audience")
		}
		let deepLink: string | undefined
		if (body.deepLink !== undefined) {
			deepLink = workflowText(body.deepLink, "Notification link", 500)
			if (
				!deepLink.startsWith("/") ||
				deepLink.startsWith("//") ||
				/[\\\u0000-\u001f\u007f]/.test(deepLink)
			) {
				throw new BadRequestException("Notification links must be internal application paths")
			}
		}
		return this.publishSystem({
			title,
			message,
			audience,
			deepLink,
			context: { ...workflowContext(body.context), companyId: actor.companyId, actorId: actor.id },
		})
	}

	async markRead(input: MarkReadInput, actorId: string): Promise<{ ok: boolean }> {
		const viewer = await this.viewer(actorId)
		await this.updateCollection(
			rows =>
				rows.map(row => {
					if (row.id !== input.id) return row
					if (!this.isVisible(row, viewer) || row.readByUserIds.includes(actorId)) return row
					return { ...row, readByUserIds: [...row.readByUserIds, actorId] }
				}),
			viewer.companyId
		)
		return { ok: true }
	}

	async markAllRead(_input: MarkAllReadInput, actorId: string): Promise<{ ok: boolean }> {
		const viewer = await this.viewer(actorId)
		await this.updateCollection(
			rows =>
				rows.map(row => {
					if (!this.isVisible(row, viewer) || row.readByUserIds.includes(actorId)) return row
					return { ...row, readByUserIds: [...row.readByUserIds, actorId] }
				}),
			viewer.companyId
		)
		return { ok: true }
	}
}
