import { ConflictException, Injectable } from "@nestjs/common"
import { and, desc, eq, gte, ilike, lte, or, sql } from "drizzle-orm"

import { createDBClient } from "@repo/db/client"
import { gamActivityLogs, gamPageCollections, users } from "@repo/db/schema"

import { requireCompanyActor } from "@/common/security/actor-policy"

import {
	companyCollectionLogModule,
	companyCollectionModule,
	validateCollectionPayload,
} from "./collection-policy"

@Injectable()
export class GamStateService {
	private readonly db = createDBClient()

	async listActivityLogs(
		actorId: string,
		params?: {
			search?: string
			moduleKey?: string
			action?: string
			dateFrom?: Date
			dateTo?: Date
			page?: number
			pageSize?: number
		}
	) {
		const actor = await requireCompanyActor(actorId)
		const page = Math.max(1, params?.page ?? 1)
		const pageSize = Math.min(100, Math.max(1, params?.pageSize ?? 10))
		const offset = (page - 1) * pageSize

		const whereConditions = [
			sql`${gamActivityLogs.moduleKey} LIKE ${"%:company:" + actor.companyId}`,
		]

		const search = params?.search?.trim()
		if (search) {
			const wildcard = `%${search}%`
			whereConditions.push(
				or(
					ilike(gamActivityLogs.moduleKey, wildcard),
					ilike(gamActivityLogs.collectionKey, wildcard),
					ilike(gamActivityLogs.action, wildcard),
					ilike(gamActivityLogs.description, wildcard),
					ilike(users.fullname, wildcard),
					ilike(users.name, wildcard),
					ilike(users.username, wildcard)
				)!
			)
		}

		if (params?.moduleKey?.trim()) {
			whereConditions.push(
				eq(
					gamActivityLogs.moduleKey,
					companyCollectionLogModule(params.moduleKey.trim(), actor.companyId)
				)
			)
		}

		if (params?.action?.trim()) {
			whereConditions.push(eq(gamActivityLogs.action, params.action.trim()))
		}

		if (params?.dateFrom) {
			whereConditions.push(gte(gamActivityLogs.createdAt, params.dateFrom))
		}

		if (params?.dateTo) {
			whereConditions.push(lte(gamActivityLogs.createdAt, params.dateTo))
		}

		const whereClause = whereConditions.length > 0 ? and(...whereConditions) : undefined

		const countRows = await this.db
			.select({
				total: sql<number>`count(*)`,
			})
			.from(gamActivityLogs)
			.leftJoin(users, eq(users.id, gamActivityLogs.actorId))
			.where(whereClause)

		const rows = await this.db
			.select({
				id: gamActivityLogs.id,
				moduleKey: gamActivityLogs.moduleKey,
				collectionKey: gamActivityLogs.collectionKey,
				action: gamActivityLogs.action,
				description: gamActivityLogs.description,
				metadata: gamActivityLogs.metadata,
				createdAt: gamActivityLogs.createdAt,
				actorId: gamActivityLogs.actorId,
				actorName: users.fullname,
				actorDisplayName: users.name,
				actorUsername: users.username,
			})
			.from(gamActivityLogs)
			.leftJoin(users, eq(users.id, gamActivityLogs.actorId))
			.where(whereClause)
			.orderBy(desc(gamActivityLogs.createdAt))
			.limit(pageSize)
			.offset(offset)

		const normalizedTotal = Number(countRows[0]?.total ?? 0)
		const totalPages = Math.max(1, Math.ceil(normalizedTotal / pageSize))

		const [stats] = await this.db
			.select({
				total: sql<number>`count(*)`,
				upserts: sql<number>`count(*) filter (where ${gamActivityLogs.action} = 'upsert')`,
				deletes: sql<number>`count(*) filter (where ${gamActivityLogs.action} = 'delete')`,
				other: sql<number>`count(*) filter (where ${gamActivityLogs.action} not in ('upsert', 'delete'))`,
			})
			.from(gamActivityLogs)
			.leftJoin(users, eq(users.id, gamActivityLogs.actorId))
			.where(whereClause)

		return {
			items: rows.map(row => ({
				...row,
				actor:
					row.actorName?.trim() ||
					row.actorDisplayName?.trim() ||
					row.actorUsername?.trim() ||
					"System",
			})),
			page,
			pageSize,
			total: normalizedTotal,
			totalPages,
			stats: {
				total: Number(stats?.total ?? 0),
				upserts: Number(stats?.upserts ?? 0),
				deletes: Number(stats?.deletes ?? 0),
				other: Number(stats?.other ?? 0),
			},
		}
	}

	async getCollection(moduleKey: string, collectionKey: string, actorId?: string) {
		// Validate namespace before database access, including anonymous reserved-key requests.
		companyCollectionModule(moduleKey, collectionKey, "")
		const actor = await requireCompanyActor(actorId)
		moduleKey = companyCollectionModule(moduleKey, collectionKey, actor.companyId)
		const [row] = await this.db
			.select({
				payload: gamPageCollections.payload,
				updatedAt: gamPageCollections.updatedAt,
				updatedBy: gamPageCollections.updatedBy,
			})
			.from(gamPageCollections)
			.where(
				and(
					eq(gamPageCollections.moduleKey, moduleKey),
					eq(gamPageCollections.collectionKey, collectionKey)
				)
			)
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
		expectedUpdatedAt?: string | null
	}) {
		companyCollectionModule(params.moduleKey, params.collectionKey, "")
		validateCollectionPayload(params.payload)
		const actor = await requireCompanyActor(params.actorId)
		const moduleKey = companyCollectionModule(
			params.moduleKey,
			params.collectionKey,
			actor.companyId
		)
		return this.writeCollection({ ...params, moduleKey, actorId: actor.id }, false)
	}

	async deleteCollection(params: {
		moduleKey: string
		collectionKey: string
		action?: string
		description?: string
		actorId?: string | null
		expectedUpdatedAt?: string | null
	}) {
		companyCollectionModule(params.moduleKey, params.collectionKey, "")
		const actor = await requireCompanyActor(params.actorId)
		const moduleKey = companyCollectionModule(
			params.moduleKey,
			params.collectionKey,
			actor.companyId
		)
		return this.writeCollection({ ...params, moduleKey, actorId: actor.id }, true)
	}

	private async writeCollection(
		params: {
			moduleKey: string
			collectionKey: string
			payload?: unknown
			action?: string
			description?: string
			actorId: string
			expectedUpdatedAt?: string | null
		},
		remove: boolean
	) {
		return this.db.transaction(async tx => {
			await tx.execute(
				sql`SELECT pg_advisory_xact_lock(hashtextextended(${params.moduleKey + ":" + params.collectionKey}, 0))`
			)
			const predicate = and(
				eq(gamPageCollections.moduleKey, params.moduleKey),
				eq(gamPageCollections.collectionKey, params.collectionKey)
			)
			const [existing] = await tx
				.select({ updatedAt: gamPageCollections.updatedAt })
				.from(gamPageCollections)
				.where(predicate)
				.limit(1)
			const currentVersion = existing?.updatedAt.toISOString() ?? null
			if (params.expectedUpdatedAt === undefined || params.expectedUpdatedAt !== currentVersion) {
				throw new ConflictException(
					"The collection changed. Reload it and supply expectedUpdatedAt (null for a new collection)."
				)
			}
			const now = new Date(Math.max(Date.now(), (existing?.updatedAt.getTime() ?? 0) + 1))
			if (remove) await tx.delete(gamPageCollections).where(predicate)
			else
				await tx
					.insert(gamPageCollections)
					.values({
						moduleKey: params.moduleKey,
						collectionKey: params.collectionKey,
						payload: params.payload,
						updatedBy: params.actorId,
						createdAt: now,
						updatedAt: now,
					})
					.onConflictDoUpdate({
						target: [gamPageCollections.moduleKey, gamPageCollections.collectionKey],
						set: { payload: params.payload, updatedBy: params.actorId, updatedAt: now },
					})
			await tx.insert(gamActivityLogs).values({
				moduleKey: params.moduleKey,
				collectionKey: params.collectionKey,
				action: remove ? "delete" : "upsert",
				description: params.description?.slice(0, 500),
				actorId: params.actorId,
				metadata: { updatedAt: now.toISOString() },
				createdAt: now,
			})
			return { ok: true, updatedAt: now.toISOString() }
		})
	}
}
