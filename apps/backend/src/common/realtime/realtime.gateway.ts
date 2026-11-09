import { Logger, type OnApplicationShutdown } from "@nestjs/common"
import {
	ConnectedSocket,
	MessageBody,
	OnGatewayConnection,
	OnGatewayDisconnect,
	SubscribeMessage,
	WebSocketGateway,
	WebSocketServer,
} from "@nestjs/websockets"
import type { Server, Socket } from "socket.io"

import { getAuth } from "@repo/auth"
import { APP_ROLES } from "@repo/contracts"
import { createDBClient } from "@repo/db/client"
import { resolveWorkspaceAccess } from "@repo/db/workspace-access"

import { isPlatformAdministrator, requireHomeActor } from "@/common/security/actor-policy"
import { env } from "@/config/env.config"

export type CollectionUpdatedEvent = {
	moduleKey: string
	collectionKey: string
	updatedAt: string
	actorId?: string | null
	companyId?: string
}

export type AppNotificationEvent = {
	id: string
	title: string
	message: string
	createdAt: string
	audience: "all" | (typeof APP_ROLES)[number]
	readByRoles: string[]
	readByUserIds: string[]
	deepLink?: string
	context?: Record<string, unknown>
}

type Binding = {
	client: Socket
	userId: string
	companyId: string
	role: string
	isAdmin: boolean
	workspaceRole: string | null
	sessionId: string
	timer: ReturnType<typeof setInterval>
}
const COLLECTION_EVENT = "collection.updated"
const NOTIFICATION_EVENT = "notification.created"
const SUBSCRIBE_EVENT = "realtime:subscribe"
const allowedOrigins = env.CORS_ORIGINS.split(",").map(origin => origin.trim())

@WebSocketGateway({
	namespace: "/realtime",
	cors: { origin: allowedOrigins, credentials: true },
	maxHttpBufferSize: 16 * 1024,
})
export class RealtimeGateway
	implements OnGatewayConnection, OnGatewayDisconnect, OnApplicationShutdown
{
	private readonly logger = new Logger(RealtimeGateway.name)
	private readonly clients = new Map<string, Binding>()
	private shuttingDown = false

	@WebSocketServer()
	server!: Server

	private async authenticate(client: Socket) {
		const origin = client.handshake.headers.origin
		if (origin && !allowedOrigins.includes(origin)) throw new Error("Origin denied")
		const headers = new Headers()
		for (const [key, value] of Object.entries(client.handshake.headers)) {
			if (typeof value === "string") headers.set(key, value)
			else if (Array.isArray(value)) headers.set(key, value.join(", "))
		}
		const session = await getAuth().api.getSession({
			headers,
			query: { disableCookieCache: true, disableRefresh: true },
		})
		if (!session?.user?.id || !session.session?.id) throw new Error("Session required")
		const home = await requireHomeActor(session.user.id)
		const access = await resolveWorkspaceAccess(createDBClient(), {
			userId: home.id,
			sessionId: session.session.id,
			homeCompanyId: home.companyId,
			homeRole: home.role,
			homeIsAdmin: home.isAdmin,
		})
		if (!access.companyId) throw new Error("Company assignment required")
		const actor = { ...home, ...access, companyId: access.companyId }
		return { actor, sessionId: session.session.id }
	}

	async handleConnection(client: Socket) {
		try {
			const { actor, sessionId } = await this.authenticate(client)
			if (!client.connected || this.shuttingDown) {
				client.disconnect(true)
				return
			}
			this.handleDisconnect(client)
			const timer = setInterval(() => {
				void this.validateClient(client)
			}, 15_000)
			timer.unref?.()
			this.clients.set(client.id, {
				client,
				userId: actor.id,
				companyId: actor.companyId,
				role: actor.role,
				isAdmin: actor.isAdmin,
				workspaceRole: actor.workspaceRole,
				sessionId,
				timer,
			})
			await client.join(`company:${actor.companyId}`)
			await client.join(`company:${actor.companyId}:user:${actor.id}`)
			if (client.connected && this.clients.has(client.id) && !this.shuttingDown) {
				client.emit("realtime.ready", { companyId: actor.companyId, userId: actor.id })
			}
		} catch {
			this.handleDisconnect(client)
			this.logger.debug("Realtime connection rejected")
			client.disconnect(true)
		}
	}

	onApplicationShutdown() {
		this.shuttingDown = true
		for (const { client } of [...this.clients.values()]) {
			this.handleDisconnect(client)
			client.disconnect(true)
		}
	}

	handleDisconnect(client: Socket) {
		const binding = this.clients.get(client.id)
		if (binding) clearInterval(binding.timer)
		this.clients.delete(client.id)
	}

	private async validateClient(client: Socket) {
		const binding = this.clients.get(client.id)
		if (!binding) return null
		try {
			const { actor, sessionId } = await this.authenticate(client)
			if (!client.connected || this.clients.get(client.id) !== binding || this.shuttingDown)
				return null
			if (
				sessionId !== binding.sessionId ||
				actor.id !== binding.userId ||
				actor.companyId !== binding.companyId ||
				actor.role !== binding.role ||
				actor.isAdmin !== binding.isAdmin ||
				actor.workspaceRole !== binding.workspaceRole
			)
				throw new Error("Session state changed")
			return binding
		} catch {
			this.handleDisconnect(client)
			client.disconnect(true)
			return null
		}
	}

	@SubscribeMessage(SUBSCRIBE_EVENT)
	async handleSubscribe(
		@ConnectedSocket() client: Socket,
		@MessageBody()
		body: {
			role?: string
			userId?: string
			collections?: Array<{ moduleKey: string; collectionKey?: string }>
		}
	) {
		const binding = await this.validateClient(client)
		if (!binding) return { ok: false }
		// Identity and rooms are server-derived. Subscription messages are only
		// compatibility hints; no caller may join a user/role/global collection room.
		if (
			(body?.role !== undefined && body.role !== binding.role) ||
			(body?.userId !== undefined && body.userId !== binding.userId)
		)
			return { ok: false }
		if (
			body?.collections !== undefined &&
			(!Array.isArray(body.collections) || body.collections.length > 32)
		)
			return { ok: false }
		for (const item of body?.collections ?? []) {
			if (
				!/^[a-zA-Z0-9_-]{1,100}$/.test(item?.moduleKey ?? "") ||
				!/^(?:[a-zA-Z0-9_-]{1,100}|\*)$/.test(item.collectionKey ?? "*")
			)
				return { ok: false }
		}
		return { ok: true }
	}

	emitCollectionUpdated(event: CollectionUpdatedEvent) {
		if (!event.companyId) return // Unknown ownership is never a global broadcast.
		void this.deliver(COLLECTION_EVENT, event, event.companyId)
	}

	emitWorkspaceResync() {
		for (const companyId of new Set([...this.clients.values()].map(binding => binding.companyId))) {
			this.emitCollectionUpdated({
				moduleKey: "workspace",
				collectionKey: "*",
				companyId,
				updatedAt: new Date().toISOString(),
			})
		}
	}

	emitNotificationCreated(notification: AppNotificationEvent) {
		const companyId =
			typeof notification.context?.companyId === "string"
				? notification.context.companyId
				: undefined
		void this.deliver(NOTIFICATION_EVENT, notification, companyId, notification.audience)
	}

	private async deliver(eventName: string, event: unknown, companyId?: string, audience?: string) {
		// Revalidate immediately before sending: a disconnected, suspended or
		// reassigned account must not receive a previously queued company event.
		await Promise.all(
			[...this.clients.values()]
				.filter(stored =>
					companyId ? stored.companyId === companyId : isPlatformAdministrator(stored.userId)
				)
				.map(async stored => {
					const binding = await this.validateClient(stored.client)
					if (!binding) return
					if (
						companyId ? binding.companyId !== companyId : !isPlatformAdministrator(binding.userId)
					)
						return
					if (audience && audience !== "all" && audience !== binding.role) return
					if (audience === "super_administrator" && binding.workspaceRole === "viewer") return
					binding.client.emit(eventName, event)
				})
		)
	}
}
