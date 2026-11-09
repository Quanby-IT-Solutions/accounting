import { HttpException, type OnApplicationShutdown } from "@nestjs/common"
import {
	ConnectedSocket,
	MessageBody,
	OnGatewayConnection,
	OnGatewayDisconnect,
	SubscribeMessage,
	WebSocketGateway,
} from "@nestjs/websockets"
import type { Socket } from "socket.io"

import {
	OCR_UPLOAD_CHUNK_BYTES,
	OCR_UPLOAD_MAX_FILE_BYTES,
	OCR_UPLOAD_SOCKET_NAMESPACE,
	OCR_UPLOAD_SOCKET_PART_EVENT,
	OCR_UPLOAD_SOCKET_PARTS_PER_FRAME,
	OCR_UPLOAD_SOCKET_READY_EVENT,
} from "@repo/contracts"

import {
	authenticateSocketWorkspace,
	socketAllowedOrigins,
} from "@/common/realtime/socket-workspace-auth"

import { OcrUploadService, type OcrUploadOwner } from "./ocr-upload.service"

type Identity = Awaited<ReturnType<typeof authenticateSocketWorkspace>>
type Binding = {
	client: Socket
	identity: Identity
	owner: OcrUploadOwner
	timer: ReturnType<typeof setInterval>
	validating: boolean
	frames: number
	bytes: number
}

/** Only scan bytes use the socket; validation, checksum and OCR stay in the existing service. */
@WebSocketGateway({
	namespace: OCR_UPLOAD_SOCKET_NAMESPACE,
	cors: { origin: socketAllowedOrigins, credentials: true },
	maxHttpBufferSize: 16 * 1024,
})
export class OcrUploadGateway
	implements OnGatewayConnection, OnGatewayDisconnect, OnApplicationShutdown
{
	private readonly clients = new Map<string, Binding>()
	private shuttingDown = false

	constructor(private readonly uploads: OcrUploadService) {}

	async handleConnection(client: Socket) {
		try {
			const identity = await authenticateSocketWorkspace(client)
			if (!client.connected || this.shuttingDown) return client.disconnect(true)
			this.handleDisconnect(client)
			const timer = setInterval(() => void this.validateClient(client), 15_000)
			timer.unref?.()
			this.clients.set(client.id, {
				client,
				identity,
				owner: {
					userId: identity.actor.id,
					sessionId: identity.sessionId,
					companyId: identity.actor.companyId,
				},
				timer,
				validating: false,
				frames: 0,
				bytes: 0,
			})
			client.emit(OCR_UPLOAD_SOCKET_READY_EVENT, { ready: true })
		} catch {
			this.handleDisconnect(client)
			client.disconnect(true)
		}
	}

	handleDisconnect(client: Socket) {
		const binding = this.clients.get(client.id)
		if (binding) clearInterval(binding.timer)
		this.clients.delete(client.id)
		// A dropped transport may fall back to HTTP with the same original
		// bytes. Explicit cancellation/expiry releases the shared upload.
	}

	onApplicationShutdown() {
		this.shuttingDown = true
		for (const { client } of [...this.clients.values()]) {
			this.handleDisconnect(client)
			client.disconnect(true)
		}
	}

	private async validateClient(client: Socket) {
		const binding = this.clients.get(client.id)
		if (!binding || binding.validating) return
		binding.validating = true
		try {
			const current = await authenticateSocketWorkspace(client)
			if (this.clients.get(client.id) !== binding || !client.connected || this.shuttingDown) return
			const before = binding.identity
			if (
				current.sessionId !== before.sessionId ||
				current.actor.id !== before.actor.id ||
				current.actor.companyId !== before.actor.companyId ||
				current.actor.role !== before.actor.role ||
				current.actor.isAdmin !== before.actor.isAdmin ||
				current.actor.workspaceRole !== before.actor.workspaceRole
			)
				throw new Error("Session state changed")
		} catch {
			if (this.clients.get(client.id) === binding) {
				this.handleDisconnect(client)
				client.disconnect(true)
			}
		} finally {
			binding.validating = false
		}
	}

	@SubscribeMessage(OCR_UPLOAD_SOCKET_PART_EVENT)
	handlePart(@ConnectedSocket() client: Socket, @MessageBody() input: unknown) {
		const binding = this.clients.get(client.id)
		if (!binding || !client.connected || this.shuttingDown)
			return { ok: false, status: 401, message: "Sign in before scanning a document." }
		if (++binding.frames > 4096) return this.capacityExceeded(client)
		if (
			!input ||
			typeof input !== "object" ||
			Array.isArray(input) ||
			Object.keys(input).length !== 3 ||
			Object.keys(input).some(key => !["uploadId", "index", "data"].includes(key))
		)
			return { ok: false, status: 400, message: "Invalid OCR scan frame." }
		const { uploadId, index, data } = input as Record<string, unknown>
		if (
			typeof uploadId !== "string" ||
			!/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(uploadId) ||
			typeof index !== "number" ||
			!Buffer.isBuffer(data)
		)
			return { ok: false, status: 400, message: "Invalid OCR scan frame." }
		if (data.length > OCR_UPLOAD_CHUNK_BYTES * OCR_UPLOAD_SOCKET_PARTS_PER_FRAME)
			return { ok: false, status: 413, message: "The OCR scan frame is too large." }
		binding.bytes += data.length
		if (binding.bytes > 2 * OCR_UPLOAD_MAX_FILE_BYTES) return this.capacityExceeded(client)
		try {
			this.uploads.putBinaryParts(binding.owner, uploadId, index, data)
			return { ok: true }
		} catch (error) {
			const status = error instanceof HttpException ? error.getStatus() : 503
			const response = error instanceof HttpException ? error.getResponse() : undefined
			const message =
				typeof response === "string"
					? response
					: response && typeof response === "object" && "message" in response
						? response.message
						: undefined
			return {
				ok: false,
				status,
				message:
					typeof message === "string" ? message : "The scan could not be transferred. Try again.",
			}
		}
	}

	private capacityExceeded(client: Socket) {
		this.handleDisconnect(client)
		client.disconnect(true)
		return { ok: false, status: 429, message: "Start a fresh scan to continue." }
	}
}
