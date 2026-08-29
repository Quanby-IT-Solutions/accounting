import { Logger } from "@nestjs/common"
import {
	ConnectedSocket,
	MessageBody,
	OnGatewayConnection,
	SubscribeMessage,
	WebSocketGateway,
	WebSocketServer,
} from "@nestjs/websockets"
import type { Server, Socket } from "socket.io"

import { APP_ROLES } from "@repo/contracts"

import { env } from "@/config/env.config"

export type CollectionUpdatedEvent = {
	moduleKey: string
	collectionKey: string
	updatedAt: string
	actorId?: string | null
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

const COLLECTION_EVENT = "collection.updated"
const NOTIFICATION_EVENT = "notification.created"
const SUBSCRIBE_EVENT = "realtime:subscribe"

function collectionRoom(moduleKey: string, collectionKey: string) {
	return `collection:${moduleKey}:${collectionKey}`
}

function collectionWildcardRoom(moduleKey: string) {
	return `collection:${moduleKey}:*`
}

@WebSocketGateway({
	namespace: "/realtime",
	cors: {
		origin: env.CORS_ORIGINS.split(",").map(origin => origin.trim()),
		credentials: true,
	},
})
export class RealtimeGateway implements OnGatewayConnection {
	private readonly logger = new Logger(RealtimeGateway.name)

	@WebSocketServer()
	server!: Server

	handleConnection(client: Socket) {
		const role = String(client.handshake.auth?.role ?? client.handshake.query?.role ?? "").trim()
		const userId = String(
			client.handshake.auth?.userId ?? client.handshake.query?.userId ?? ""
		).trim()

		if (role) {
			void client.join(`role:${role}`)
		}
		if (userId) {
			void client.join(`user:${userId}`)
		}

		this.logger.debug(
			`Realtime client connected: ${client.id} role=${role || "n/a"} userId=${userId || "n/a"}`
		)
	}

	@SubscribeMessage(SUBSCRIBE_EVENT)
	handleSubscribe(
		@ConnectedSocket() client: Socket,
		@MessageBody()
		body: {
			role?: string
			userId?: string
			collections?: Array<{ moduleKey: string; collectionKey?: string }>
		}
	) {
		const role = String(body?.role ?? "").trim()
		const userId = String(body?.userId ?? "").trim()
		if (role) void client.join(`role:${role}`)
		if (userId) void client.join(`user:${userId}`)

		for (const collection of body?.collections ?? []) {
			const moduleKey = String(collection?.moduleKey ?? "").trim()
			if (!moduleKey) continue
			const key = String(collection?.collectionKey ?? "*").trim() || "*"
			void client.join(collectionRoom(moduleKey, key))
		}

		return { ok: true }
	}

	emitCollectionUpdated(event: CollectionUpdatedEvent) {
		this.server.emit(COLLECTION_EVENT, event)
		this.server
			.to(collectionRoom(event.moduleKey, event.collectionKey))
			.emit(COLLECTION_EVENT, event)
		this.server.to(collectionWildcardRoom(event.moduleKey)).emit(COLLECTION_EVENT, event)
	}

	emitNotificationCreated(notification: AppNotificationEvent) {
		if (notification.audience === "all") {
			this.server.emit(NOTIFICATION_EVENT, notification)
			return
		}
		this.server.to(`role:${notification.audience}`).emit(NOTIFICATION_EVENT, notification)
	}
}
