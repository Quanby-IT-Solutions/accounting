import {
	Injectable,
	Logger,
	NestInterceptor,
	type CallHandler,
	type ExecutionContext,
} from "@nestjs/common"
import type { Request, Response } from "express"
import type { Observable } from "rxjs"

import { APP_ROLES } from "@repo/contracts"

import type { AppNotificationEvent } from "@/common/realtime/realtime.gateway"
import { RealtimeService } from "@/common/realtime/realtime.service"
import { requireCompanyActor } from "@/common/security/actor-policy"

type RealtimeActor = { id?: string; companyId?: string | null }
type RealtimeRequest = Request & {
	currentActor?: RealtimeActor
	user?: RealtimeActor
	session?: { user?: RealtimeActor }
	qlegalActorId?: string
}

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
	// These POSTs render or calculate previews and can run automatically after
	// refetches. Broadcasting them would cause an invalidation/preview loop.
	if (/^\/api\/v[1-9]\d*\/(?:accounting\/invoice-pdf|e-journal\/preview)\/?$/.test(path)) {
		return null
	}
	if (/^\/api\/v[1-9]\d*\/bir-forms\/prefill\/?$/.test(path)) {
		// VAT/percentage-tax preparation without a source creates a report. Other
		// prefill requests only read the company or an existing report.
		const createsReport =
			["2550Q", "2551Q"].includes(String(request.body?.formType)) && !request.body?.reportRunId
		if (!createsReport) return null
	}

	const fromGamState = path.match(/\/api\/v[1-9]\d*\/gam\/state\/([^/]+)\/([^/]+)$/)
	if (fromGamState) {
		return {
			moduleKey: decodeSafe(fromGamState[1] ?? ""),
			collectionKey: decodeSafe(fromGamState[2] ?? "rows"),
		}
	}

	const fromPages = path.match(/\/api\/v[1-9]\d*\/pages\/([^/]+)$/)
	if (fromPages) {
		return {
			moduleKey: decodeSafe(fromPages[1] ?? ""),
			collectionKey:
				String(queryParams.get("collection") ?? request.body?.collectionKey ?? "rows").trim() ||
				"rows",
		}
	}

	const resource = path.match(/^\/api\/v[1-9]\d*\/([a-zA-Z0-9_-]+)(?:\/|$)/)?.[1]
	if (!resource || ["auth", "ocr", "upload", "uploads"].includes(resource)) return null
	return { moduleKey: resource, collectionKey: "*" }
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
	private readonly logger = new Logger(CollectionRealtimeInterceptor.name)

	constructor(private readonly realtime: RealtimeService) {}

	intercept(context: ExecutionContext, next: CallHandler): Observable<unknown> {
		if (context.getType() !== "http") return next.handle()
		const request = context.switchToHttp().getRequest<RealtimeRequest>()
		const method = String(request.method ?? "").toUpperCase()
		if (!["POST", "PUT", "PATCH", "DELETE"].includes(method)) {
			return next.handle()
		}

		const target = resolveCollectionTarget(request)
		if (!target) {
			return next.handle()
		}

		const response = context.switchToHttp().getResponse<Response>()
		// oRPC and @Res handlers send their own responses. Their controller return
		// values are not proof that a mutation succeeded or committed.
		const onFinish = () => {
			cleanup()
			if (response.statusCode < 200 || response.statusCode >= 300) return
			void this.publish(request, target).catch(() => {
				this.logger.warn("Unable to publish completed workspace mutation")
			})
		}
		const cleanup = () => {
			response.off("finish", onFinish)
			response.off("close", cleanup)
		}
		response.once("finish", onFinish)
		response.once("close", cleanup)
		return next.handle()
	}

	private async publish(
		request: RealtimeRequest,
		target: { moduleKey: string; collectionKey: string }
	) {
		// Integration keys are validated by QlegalAccessGuard and may accompany a
		// browser session for a different account. Use the integration actor first.
		const actor = request.qlegalActorId
			? await requireCompanyActor(request.qlegalActorId)
			: (request.currentActor ?? request.user ?? request.session?.user)
		if (!actor?.id || !actor.companyId) return
		const companyId = actor.companyId
		this.realtime.emitCollectionUpdated({
			moduleKey: target.moduleKey,
			collectionKey: target.collectionKey,
			updatedAt: new Date().toISOString(),
			actorId: actor.id,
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
	}
}
