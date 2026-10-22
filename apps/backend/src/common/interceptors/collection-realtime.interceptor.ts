import {
	Injectable,
	NestInterceptor,
	type CallHandler,
	type ExecutionContext,
} from "@nestjs/common"
import { tap } from "rxjs"

import { APP_ROLES } from "@repo/contracts"

import type { AppNotificationEvent } from "@/common/realtime/realtime.gateway"
import { RealtimeService } from "@/common/realtime/realtime.service"

function parseUrlParts(originalUrl: string) {
	const [pathRaw = "", query = ""] = originalUrl.split("?")
	const path = String(pathRaw)
	const queryParams = new URLSearchParams(query)
	return { path, queryParams }
}

function decodeSafe(value: string) {
	try {
		return decodeURIComponent(value)
	} catch {
		return value
	}
}

function resolveCollectionTarget(request: {
	originalUrl?: string
	body?: Record<string, unknown>
}) {
	const rawUrl = request.originalUrl ?? ""
	const { path, queryParams } = parseUrlParts(rawUrl)

	const fromGamState = path.match(/\/api\/v1\/gam\/state\/([^/]+)\/([^/]+)$/)
	if (fromGamState) {
		return {
			moduleKey: decodeSafe(fromGamState[1] ?? ""),
			collectionKey: decodeSafe(fromGamState[2] ?? "rows"),
		}
	}

	const fromPages = path.match(/\/api\/v1\/pages\/([^/]+)$/)
	if (fromPages) {
		return {
			moduleKey: decodeSafe(fromPages[1] ?? ""),
			collectionKey:
				String(queryParams.get("collection") ?? request.body?.collectionKey ?? "rows").trim() ||
				"rows",
		}
	}

	return null
}

function extractLatestNotification(payload: unknown): AppNotificationEvent | null {
	if (!Array.isArray(payload) || payload.length === 0) return null
	const latest = payload[0]
	if (!latest || typeof latest !== "object") return null
	const record = latest as Record<string, unknown>

	const id = String(record.id ?? "").trim()
	const title = String(record.title ?? "").trim()
	const message = String(record.message ?? "").trim()
	if (!id || !title || !message) return null

	const audienceRaw = String(record.audience ?? "all").trim()
	const audience = APP_ROLES.includes(audienceRaw as (typeof APP_ROLES)[number])
		? (audienceRaw as AppNotificationEvent["audience"])
		: "all"

	const readByRoles = Array.isArray(record.readByRoles)
		? record.readByRoles.map(value => String(value)).filter(Boolean)
		: []
	const readByUserIds = Array.isArray(record.readByUserIds)
		? record.readByUserIds.map(value => String(value)).filter(Boolean)
		: []

	return {
		id,
		title,
		message,
		createdAt: String(record.createdAt ?? new Date().toISOString()),
		audience,
		readByRoles,
		readByUserIds,
		deepLink: typeof record.deepLink === "string" ? record.deepLink : undefined,
		context:
			typeof record.context === "object" && record.context !== null
				? (record.context as Record<string, unknown>)
				: undefined,
	}
}

@Injectable()
export class CollectionRealtimeInterceptor implements NestInterceptor {
	constructor(private readonly realtime: RealtimeService) {}

	intercept(context: ExecutionContext, next: CallHandler) {
		const request = context.switchToHttp().getRequest<{
			method?: string
			originalUrl?: string
			body?: Record<string, unknown>
			session?: { user?: { id?: string; companyId?: string } }
			user?: { id?: string; companyId?: string }
		}>()
		const method = String(request.method ?? "").toUpperCase()
		if (method !== "PUT" && method !== "DELETE") {
			return next.handle()
		}

		const target = resolveCollectionTarget(request)
		if (!target) {
			return next.handle()
		}

		return next.handle().pipe(
			tap(() => {
				const updatedAt = new Date().toISOString()
				const actor = request.user ?? request.session?.user
				const actorId = actor?.id ?? null
				const companyId = actor?.companyId

				this.realtime.emitCollectionUpdated({
					moduleKey: target.moduleKey,
					collectionKey: target.collectionKey,
					updatedAt,
					actorId,
					companyId,
				})

				if (target.moduleKey === "system-notifications") {
					const latest = extractLatestNotification(request.body?.payload)
					if (latest) {
						this.realtime.emitNotificationCreated({
							...latest,
							context: { ...latest.context, companyId },
						})
					}
				}
			})
		)
	}
}
