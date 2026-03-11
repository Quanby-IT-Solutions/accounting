import { Injectable } from "@nestjs/common"
import { and, eq } from "drizzle-orm"

import { createDBClient } from "@repo/db/client"
import { gamActivityLogs, gamPageCollections } from "@repo/db/schema"

@Injectable()
export class GamStateService {
	private readonly db = createDBClient()

	async getCollection(moduleKey: string, collectionKey: string) {
		const [row] = await this.db
			.select({
				payload: gamPageCollections.payload,
				updatedAt: gamPageCollections.updatedAt,
				updatedBy: gamPageCollections.updatedBy,
			})
			.from(gamPageCollections)
			.where(and(eq(gamPageCollections.moduleKey, moduleKey), eq(gamPageCollections.collectionKey, collectionKey)))
			.limit(1)

		if (!row) {
			return {
				found: false,
				payload: null,
			}
		}

		return {
			found: true,
			payload: row.payload,
			updatedAt: row.updatedAt,
			updatedBy: row.updatedBy,
		}
	}

	async upsertCollection(params: {
		moduleKey: string
		collectionKey: string
		payload: unknown
		action?: string
		description?: string
		actorId?: string | null
	}) {
		const now = new Date()
		const action = params.action?.trim().slice(0, 80) || "upsert"
		const description = params.description?.slice(0, 500)

		await this.db
			.insert(gamPageCollections)
			.values({
				moduleKey: params.moduleKey,
				collectionKey: params.collectionKey,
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
			moduleKey: params.moduleKey,
			collectionKey: params.collectionKey,
			action,
			description,
			actorId: params.actorId ?? null,
			metadata: {
				moduleKey: params.moduleKey,
				collectionKey: params.collectionKey,
				updatedAt: now.toISOString(),
			},
			createdAt: now,
		})

		return { ok: true }
	}
}
