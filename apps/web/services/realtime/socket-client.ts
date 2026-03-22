"use client"

import { io, type Socket } from "socket.io-client"

import { env } from "@/env"
import type { V1Outputs } from "@/services/orpc/contract-types"

export type RealtimeCollectionUpdatedEvent = {
	moduleKey: string
	collectionKey: string
	updatedAt: string
	actorId?: string | null
}

export type RealtimeNotificationEvent = V1Outputs["notifications"]["publish"]

type CollectionSubscription = {
	moduleKey: string
	collectionKey?: string
}

const COLLECTION_UPDATED_EVENT = "collection.updated"
const NOTIFICATION_CREATED_EVENT = "notification.created"
const SUBSCRIBE_EVENT = "realtime:subscribe"

let socketClient: Socket | null = null

function resolveRealtimeBaseUrl() {
	const apiBase = env.NEXT_PUBLIC_API_BASE_URL.replace(/\/+$/, "")
	if (/\/api$/i.test(apiBase)) {
		return apiBase.replace(/\/api$/i, "")
	}
	return apiBase
}

function ensureSocketClient() {
	if (socketClient) return socketClient

	socketClient = io(`${resolveRealtimeBaseUrl()}/realtime`, {
		withCredentials: true,
		transports: ["websocket", "polling"],
		autoConnect: true,
		reconnection: true,
	})

	return socketClient
}

export function subscribeRealtimeCollections(collections: CollectionSubscription[]) {
	const socket = ensureSocketClient()
	const normalized = collections
		.map(collection => ({
			moduleKey: String(collection.moduleKey || "").trim(),
			collectionKey: String(collection.collectionKey || "").trim() || "*",
		}))
		.filter(collection => collection.moduleKey.length > 0)

	if (normalized.length === 0) {
		return () => {}
	}

	const subscribe = () => {
		socket.emit(SUBSCRIBE_EVENT, { collections: normalized })
	}

	subscribe()
	socket.on("connect", subscribe)

	return () => {
		socket.off("connect", subscribe)
	}
}

export function onRealtimeCollectionUpdated(
	handler: (event: RealtimeCollectionUpdatedEvent) => void,
) {
	const socket = ensureSocketClient()
	socket.on(COLLECTION_UPDATED_EVENT, handler)
	return () => {
		socket.off(COLLECTION_UPDATED_EVENT, handler)
	}
}

export function onRealtimeNotificationCreated(
	handler: (event: RealtimeNotificationEvent) => void,
) {
	const socket = ensureSocketClient()
	socket.on(NOTIFICATION_CREATED_EVENT, handler)
	return () => {
		socket.off(NOTIFICATION_CREATED_EVENT, handler)
	}
}
