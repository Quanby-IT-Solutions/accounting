"use client"

import { io, type Socket } from "socket.io-client"

import type { V1Outputs } from "@/services/orpc/contract-types"

export type RealtimeCollectionUpdatedEvent = {
	moduleKey: string
	collectionKey: string
	updatedAt: string
	actorId?: string | null
	companyId?: string
}
export type RealtimeNotificationEvent = V1Outputs["notifications"]["list"][number]
export type RealtimeIdentity = { userId: string; companyId: string }
export type RealtimeConnectionState =
	"idle" | "connecting" | "connected" | "reconnecting" | "disconnected"

let socketClient: Socket | null = null
let identity: RealtimeIdentity | null = null
let connectionState: RealtimeConnectionState = "idle"
const statusListeners = new Set<() => void>()

function setConnectionState(next: RealtimeConnectionState) {
	if (next === connectionState) return
	connectionState = next
	statusListeners.forEach(listener => listener())
}
export function getRealtimeConnectionState() {
	return connectionState
}
export function subscribeRealtimeConnectionState(listener: () => void) {
	statusListeners.add(listener)
	return () => {
		statusListeners.delete(listener)
	}
}
function ensureSocketClient() {
	if (socketClient) return socketClient
	// Cookies stay on the app origin; Next/nginx/ALB routes /socket.io to the API.
	socketClient = io(`${window.location.origin}/realtime`, {
		path: "/socket.io",
		withCredentials: true,
		transports: ["websocket", "polling"],
		tryAllTransports: true,
		autoConnect: false,
		reconnection: true,
	})
	socketClient.on("connect", () => setConnectionState("connecting"))
	socketClient.on("realtime.ready", (ready: RealtimeIdentity) => {
		if (ready?.companyId === identity?.companyId && ready?.userId === identity?.userId)
			setConnectionState("connected")
	})
	socketClient.on("disconnect", reason => {
		setConnectionState(
			identity && reason !== "io server disconnect" ? "reconnecting" : "disconnected"
		)
	})
	socketClient.on("connect_error", () => setConnectionState(identity ? "reconnecting" : "idle"))
	return socketClient
}
export function connectRealtime(nextIdentity: RealtimeIdentity) {
	const socket = ensureSocketClient()
	if (identity?.userId !== nextIdentity.userId || identity?.companyId !== nextIdentity.companyId)
		socket.disconnect()
	identity = nextIdentity
	setConnectionState("connecting")
	socket.connect()
	return () => {
		if (identity !== nextIdentity) return
		identity = null
		socket.disconnect()
		setConnectionState("idle")
	}
}

/** Re-authenticate a server-closed transport without changing its cleanup owner. */
export function reconnectRealtime(expected: RealtimeIdentity) {
	if (identity?.userId !== expected.userId || identity?.companyId !== expected.companyId) return
	setConnectionState("connecting")
	ensureSocketClient().connect()
}
export function onRealtimeReady(handler: (event: RealtimeIdentity) => void) {
	const socket = ensureSocketClient()
	socket.on("realtime.ready", handler)
	return () => {
		socket.off("realtime.ready", handler)
	}
}
export function onRealtimeCollectionUpdated(
	handler: (event: RealtimeCollectionUpdatedEvent) => void
) {
	const socket = ensureSocketClient()
	socket.on("collection.updated", handler)
	return () => {
		socket.off("collection.updated", handler)
	}
}
export function onRealtimeNotificationCreated(handler: (event: RealtimeNotificationEvent) => void) {
	const socket = ensureSocketClient()
	socket.on("notification.created", handler)
	return () => {
		socket.off("notification.created", handler)
	}
}
