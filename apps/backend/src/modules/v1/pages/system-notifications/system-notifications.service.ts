import { Injectable } from "@nestjs/common"
import { and, desc, eq } from "drizzle-orm"

import { createDBClient } from "@repo/db/client"
import { gamActivityLogs, gamPageCollections } from "@repo/db/schema"

@Injectable()
export class SystemNotificationsPageService {
	private readonly db = createDBClient()
	private readonly moduleKey = "system-notifications"

	async listCollections() {
		return this.db
			.select({
				collectionKey: gamPageCollections.collectionKey,
				updatedAt: gamPageCollections.updatedAt,
			})
			.from(gamPageCollections)
			.where(eq(gamPageCollections.moduleKey, this.moduleKey))
			.orderBy(desc(gamPageCollections.updatedAt))
	}

	async getCollection(collectionKey = "rows") {
		const [row] = await this.db
			.select({
				payload: gamPageCollections.payload,
				updatedAt: gamPageCollections.updatedAt,
				updatedBy: gamPageCollections.updatedBy,
			})
			.from(gamPageCollections)
			.where(
				and(
					eq(gamPageCollections.moduleKey, this.moduleKey),
					eq(gamPageCollections.collectionKey, collectionKey)
				)
			)
			.limit(1)

		if (!row) return { found: false, payload: null }
		return { found: true, payload: row.payload, updatedAt: row.updatedAt, updatedBy: row.updatedBy }
	}

	async upsertCollection(params: {
		collectionKey?: string
		payload: unknown
		action?: string
		description?: string
		actorId?: string | null
	}) {
		const collectionKey = params.collectionKey ?? "rows"
		const action = params.action?.trim().slice(0, 80) || "upsert"
		const description = params.description?.slice(0, 500)
		const now = new Date()

		await this.db
			.insert(gamPageCollections)
			.values({
				moduleKey: this.moduleKey,
				collectionKey,
				payload: params.payload,
				updatedBy: params.actorId ?? null,
				createdAt: now,
				updatedAt: now,
			})
			.onConflictDoUpdate({
				target: [gamPageCollections.moduleKey, gamPageCollections.collectionKey],
				set: {
					payload: params.payload,
					updatedBy: params.actorId ?? null,
					updatedAt: now,
				},
			})

		await this.db.insert(gamActivityLogs).values({
			moduleKey: this.moduleKey,
			collectionKey,
			action,
			description,
			actorId: params.actorId ?? null,
			metadata: { moduleKey: this.moduleKey, collectionKey, updatedAt: now.toISOString() },
			createdAt: now,
		})

		return { ok: true }
	}

	async deleteCollection(params?: {
		collectionKey?: string
		action?: string
		description?: string
		actorId?: string | null
	}) {
		const collectionKey = params?.collectionKey ?? "rows"
		const action = params?.action?.trim().slice(0, 80) || "delete"
		const description = params?.description?.slice(0, 500)
		const now = new Date()

		await this.db
			.delete(gamPageCollections)
			.where(
				and(
					eq(gamPageCollections.moduleKey, this.moduleKey),
					eq(gamPageCollections.collectionKey, collectionKey)
				)
			)

		await this.db.insert(gamActivityLogs).values({
			moduleKey: this.moduleKey,
			collectionKey,
			action,
			description,
			actorId: params?.actorId ?? null,
			metadata: { moduleKey: this.moduleKey, collectionKey, updatedAt: now.toISOString() },
			createdAt: now,
		})

		return { ok: true }
	}
}
