import { io, type Socket } from "socket.io-client"

import {
	OCR_UPLOAD_CHUNK_BYTES,
	OCR_UPLOAD_CONCURRENCY,
	OCR_UPLOAD_SOCKET_NAMESPACE,
	OCR_UPLOAD_SOCKET_PART_EVENT,
	OCR_UPLOAD_SOCKET_PARTS_PER_FRAME,
	OCR_UPLOAD_SOCKET_READY_EVENT,
	type OcrUploadTicket,
} from "@repo/contracts"

const FRAME_BYTES = OCR_UPLOAD_CHUNK_BYTES * OCR_UPLOAD_SOCKET_PARTS_PER_FRAME
const CONNECTION_TIMEOUT_MS = 3_000
const ACK_TIMEOUT_MS = 5_000

/** A single authenticated connection avoids an HTTP round trip for every small part. */
export async function streamOcrUpload(
	ticket: OcrUploadTicket,
	bytes: Uint8Array,
	signal: AbortSignal,
	onProgress: (completedBytes: number) => void
): Promise<boolean> {
	signal.throwIfAborted()
	if (typeof window === "undefined") return false
	const controller = new AbortController()
	const abort = () => controller.abort()
	signal.addEventListener("abort", abort, { once: true })
	let socket: Socket | undefined
	try {
		signal.throwIfAborted()
		socket = io(`${window.location.origin}${OCR_UPLOAD_SOCKET_NAMESPACE}`, {
			path: "/socket.io",
			transports: ["websocket"],
			forceNew: true,
			reconnection: false,
			timeout: CONNECTION_TIMEOUT_MS,
			withCredentials: true,
			autoConnect: false,
		})
		const connection = socket
		const ready = await new Promise<boolean>((resolve, reject) => {
			let finished = false
			const finish = (result: boolean, cancelled = false) => {
				if (finished) return
				finished = true
				clearTimeout(timer)
				controller.signal.removeEventListener("abort", cancel)
				connection.off(OCR_UPLOAD_SOCKET_READY_EVENT, connected)
				connection.off("connect_error", unavailable)
				connection.off("disconnect", unavailable)
				if (cancelled) reject(new DOMException("Scan cancelled.", "AbortError"))
				else resolve(result)
			}
			const connected = () => finish(true)
			const unavailable = () => finish(false)
			const cancel = () => finish(false, true)
			const timer = setTimeout(unavailable, CONNECTION_TIMEOUT_MS)
			connection.once(OCR_UPLOAD_SOCKET_READY_EVENT, connected)
			connection.once("connect_error", unavailable)
			connection.once("disconnect", unavailable)
			controller.signal.addEventListener("abort", cancel, { once: true })
			if (controller.signal.aborted) cancel()
			else connection.connect()
		})
		if (!ready || !connection.connected) return false
		let offset = 0
		let completed = 0
		const disconnected = () => controller.abort()
		connection.on("disconnect", disconnected)
		const send = (start: number, data: ArrayBuffer) =>
			new Promise<void>((resolve, reject) => {
				let finished = false
				const finish = (ok: boolean) => {
					if (finished) return
					finished = true
					clearTimeout(timer)
					controller.signal.removeEventListener("abort", cancel)
					if (ok) resolve()
					else reject(new Error("The fast scan connection was interrupted."))
				}
				const cancel = () => finish(false)
				const timer = setTimeout(cancel, ACK_TIMEOUT_MS)
				controller.signal.addEventListener("abort", cancel, { once: true })
				if (controller.signal.aborted) cancel()
				else
					connection.emit(
						OCR_UPLOAD_SOCKET_PART_EVENT,
						{ uploadId: ticket.uploadId, index: start / OCR_UPLOAD_CHUNK_BYTES, data },
						(reply: unknown) => {
							finish(
								Boolean(
									reply && typeof reply === "object" && (reply as { ok?: unknown }).ok === true
								)
							)
						}
					)
			})
		const worker = async () => {
			try {
				while (offset < bytes.length) {
					controller.signal.throwIfAborted()
					const start = offset
					offset += FRAME_BYTES
					const part = bytes.slice(start, Math.min(bytes.length, start + FRAME_BYTES))
					await send(start, part.buffer)
					controller.signal.throwIfAborted()
					completed += part.byteLength
					onProgress(completed)
				}
			} catch (error) {
				controller.abort()
				throw error
			}
		}
		const outcomes = await Promise.allSettled(
			Array.from(
				{ length: Math.min(OCR_UPLOAD_CONCURRENCY, Math.ceil(bytes.length / FRAME_BYTES)) },
				worker
			)
		)
		connection.off("disconnect", disconnected)
		signal.throwIfAborted()
		return outcomes.every(outcome => outcome.status === "fulfilled")
	} catch {
		signal.throwIfAborted()
		return false
	} finally {
		controller.abort()
		signal.removeEventListener("abort", abort)
		socket?.disconnect()
		socket?.removeAllListeners()
	}
}
