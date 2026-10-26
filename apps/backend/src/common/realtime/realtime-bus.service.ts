import { Injectable, Logger, type OnModuleDestroy, type OnModuleInit } from "@nestjs/common"
import { randomUUID } from "node:crypto"
import { Client, type ClientConfig, type Notification } from "pg"

import { createDBClient } from "@repo/db/client"

export type RealtimeBusEvent = {
	companyId: string
	moduleKey: string
	collectionKey: string
	updatedAt: string
	actorId?: string | null
}

const CHANNEL = "quanby_workspace_updates_v1"
const MAX_PAYLOAD_BYTES = 7000

/** LISTEN needs a persistent database session, separate from the request pool. */
export function realtimeListenerConfig(config: ClientConfig): ClientConfig {
	const connectionString = config.connectionString
	if (!connectionString) return config
	const url = new URL(connectionString)
	if (
		url.port === "6543" &&
		(url.hostname.endsWith(".pooler.supabase.com") || url.hostname.endsWith(".supabase.co"))
	) {
		throw new Error("Set REALTIME_DATABASE_URL to a direct or session-mode PostgreSQL endpoint")
	}
	return config
}

function isBusEvent(value: unknown): value is RealtimeBusEvent {
	if (!value || typeof value !== "object") return false
	const event = value as Record<string, unknown>
	return (
		["companyId", "moduleKey", "collectionKey", "updatedAt"].every(
			key => typeof event[key] === "string" && event[key].length > 0 && event[key].length <= 500
		) &&
		(event.actorId === undefined ||
			event.actorId === null ||
			(typeof event.actorId === "string" && event.actorId.length <= 500))
	)
}

function metadataOnly(event: RealtimeBusEvent): RealtimeBusEvent {
	return {
		companyId: event.companyId,
		moduleKey: event.moduleKey,
		collectionKey: event.collectionKey,
		updatedAt: event.updatedAt,
		actorId: event.actorId,
	}
}

/** Metadata only: clients refetch through the normal authenticated HTTP APIs. */
@Injectable()
export class RealtimeBusService implements OnModuleInit, OnModuleDestroy {
	private readonly logger = new Logger(RealtimeBusService.name)
	private readonly instanceId = randomUUID()
	private readonly listeners = new Set<(event: RealtimeBusEvent) => void>()
	private readonly reconnectListeners = new Set<() => void>()
	private client: Client | null = null
	private reconnectTimer: ReturnType<typeof setTimeout> | null = null
	private stopping = false
	private reconnectDelay = 1000
	private readonly db = createDBClient(process.env.REALTIME_DATABASE_URL)

	onModuleInit() {
		try {
			realtimeListenerConfig(this.db.$client.options)
		} catch {
			this.logger.error(
				"Cross-instance realtime requires REALTIME_DATABASE_URL using direct Postgres or session pooling; transaction pooling cannot LISTEN"
			)
			return
		}
		void this.connect()
	}

	async onModuleDestroy() {
		this.stopping = true
		if (this.reconnectTimer) clearTimeout(this.reconnectTimer)
		this.reconnectTimer = null
		const client = this.client
		this.client = null
		if (client) await client.end().catch(() => {})
		this.listeners.clear()
		this.reconnectListeners.clear()
	}

	subscribe(handler: (event: RealtimeBusEvent) => void) {
		this.listeners.add(handler)
		return () => {
			this.listeners.delete(handler)
		}
	}

	subscribeReconnect(handler: () => void) {
		this.reconnectListeners.add(handler)
		return () => {
			this.reconnectListeners.delete(handler)
		}
	}

	publish(event: RealtimeBusEvent) {
		if (this.stopping || !isBusEvent(event)) return
		event = metadataOnly(event)
		this.deliver(event)
		const payload = JSON.stringify({ instanceId: this.instanceId, event })
		if (Buffer.byteLength(payload, "utf8") >= MAX_PAYLOAD_BYTES) {
			this.logger.warn("Realtime update metadata exceeded the broadcast limit")
			return
		}
		void this.db.$client.query("SELECT pg_notify($1, $2)", [CHANNEL, payload]).catch(() => {
			// The mutation already committed. Do not turn a successful write into an error.
			this.logger.warn("Realtime peer publication failed; clients will resync on reconnect")
		})
	}

	private deliver(event: RealtimeBusEvent) {
		for (const handler of this.listeners) {
			try {
				handler(event)
			} catch {
				this.logger.warn("Realtime update listener failed")
			}
		}
	}

	private receive(message: Notification) {
		if (message.channel !== CHANNEL || !message.payload) return
		if (Buffer.byteLength(message.payload, "utf8") >= MAX_PAYLOAD_BYTES) return
		try {
			const envelope = JSON.parse(message.payload) as { instanceId?: string; event?: unknown }
			if (envelope.instanceId === this.instanceId || !isBusEvent(envelope.event)) return
			this.deliver(metadataOnly(envelope.event))
		} catch {
			// Never trust arbitrary NOTIFY payloads or expose them in logs.
		}
	}

	private async connect() {
		if (this.stopping) return
		const config = this.db.$client.options
		const client = new Client(realtimeListenerConfig(config))
		this.client = client
		const disconnected = () => {
			if (this.client !== client) return
			this.client = null
			void client.end().catch(() => {})
			this.scheduleReconnect()
		}
		client.on("error", disconnected)
		client.on("end", disconnected)
		client.on("notification", message => this.receive(message))
		try {
			await client.connect()
			await client.query(`LISTEN ${CHANNEL}`)
			if (this.stopping || this.client !== client) return
			this.reconnectDelay = 1000
			// Also resync after a failed initial connection: browser clients may
			// already be connected by the time LISTEN first becomes available.
			for (const handler of this.reconnectListeners) {
				try {
					handler()
				} catch {
					this.logger.warn("Realtime reconnect listener failed")
				}
			}
		} catch {
			disconnected()
		}
	}

	private scheduleReconnect() {
		if (this.stopping || this.reconnectTimer) return
		this.logger.warn("Realtime database listener disconnected; retrying")
		this.reconnectTimer = setTimeout(() => {
			this.reconnectTimer = null
			void this.connect()
		}, this.reconnectDelay)
		this.reconnectTimer.unref?.()
		this.reconnectDelay = Math.min(this.reconnectDelay * 2, 30_000)
	}
}
