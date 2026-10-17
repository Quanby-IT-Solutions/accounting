import { ForbiddenException, Injectable } from "@nestjs/common"
import { and, desc, eq, gte, ilike, lte, or, sql } from "drizzle-orm"

import { createDBClient } from "@repo/db/client"
import { gamActivityLogs, gamPageCollections, users } from "@repo/db/schema"

function assertPublicCollection(moduleKey: string) {
	if (moduleKey.startsWith("offline-sync"))
		throw new ForbiddenException("Offline sync receipts are managed by the server.")
}

@Injectable()
export class GamStateService {
	private readonly db = createDBClient()

	async listActivityLogs(params?: {
		search?: string
		moduleKey?: string
		action?: string
		dateFrom?: Date
		dateTo?: Date
		page?: number
		pageSize?: number
	}) {
		const page = Math.max(1, params?.page ?? 1)
		const pageSize = Math.min(100, Math.max(1, params?.pageSize ?? 10))
		const offset = (page - 1) * pageSize

		const whereConditions: Array<ReturnType<typeof eq> | ReturnType<typeof ilike> | ReturnType<typeof gte> | ReturnType<typeof lte> | ReturnType<typeof or>> = []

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
					ilike(users.username, wildcard),
				)!,
			)
		}

		if (params?.moduleKey?.trim()) {
			whereConditions.push(eq(gamActivityLogs.moduleKey, params.moduleKey.trim()))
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

	async getCollection(moduleKey: string, collectionKey: string) {
		assertPublicCollection(moduleKey)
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
		assertPublicCollection(params.moduleKey)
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

	async deleteCollection(params: {
		moduleKey: string
		collectionKey: string
		action?: string
		description?: string
		actorId?: string | null
	}) {
		assertPublicCollection(params.moduleKey)
		const now = new Date()
		const action = params.action?.trim().slice(0, 80) || "delete"
		const description = params.description?.slice(0, 500)

		await this.db
			.delete(gamPageCollections)
			.where(and(eq(gamPageCollections.moduleKey, params.moduleKey), eq(gamPageCollections.collectionKey, params.collectionKey)))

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
