import {
	OCR_UPLOAD_BASE_PATH,
	OCR_UPLOAD_CHUNK_BYTES,
	OCR_UPLOAD_CONCURRENCY,
	OCR_UPLOAD_MAX_FILE_BYTES,
	type OcrUploadMetadata,
	type OcrUploadTicket,
} from "@repo/contracts"

import type { SourceDocumentOcrType } from "../components/source-document-ocr-dialog"
import { ocrErrorMessage, validateOcrFile } from "./ocr-client"
import { streamOcrUpload } from "./ocr-stream"

const MAX_REQUEST_BODY_BYTES = 4266
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

export type OcrUploadProgress = { phase: "uploading" | "reading"; percent: number }

function abortable<T>(signal: AbortSignal, operation: () => Promise<T>): Promise<T> {
	return new Promise((resolve, reject) => {
		const cancel = () => reject(new DOMException("Invoice upload was cancelled.", "AbortError"))
		if (signal.aborted) {
			cancel()
			return
		}
		signal.addEventListener("abort", cancel, { once: true })
		Promise.resolve()
			.then(() => {
				signal.throwIfAborted()
				return operation()
			})
			.then(
				value => {
					signal.removeEventListener("abort", cancel)
					resolve(value)
				},
				error => {
					signal.removeEventListener("abort", cancel)
					reject(error)
				}
			)
	})
}

function uploadId(value: unknown): string | null {
	if (!value || typeof value !== "object") return null
	const id = (value as Record<string, unknown>).uploadId
	return typeof id === "string" && UUID.test(id) ? id : null
}

function validateTicket(value: unknown, fileSize: number): OcrUploadTicket {
	const ticket = value as Partial<OcrUploadTicket> | null
	if (
		!uploadId(value) ||
		!ticket ||
		ticket.chunkBytes !== OCR_UPLOAD_CHUNK_BYTES ||
		ticket.totalParts !== Math.ceil(fileSize / OCR_UPLOAD_CHUNK_BYTES) ||
		typeof ticket.expiresAt !== "string" ||
		!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?(?:Z|[+-]\d{2}:\d{2})$/.test(
			ticket.expiresAt
		) ||
		!Number.isFinite(Date.parse(ticket.expiresAt))
	)
		throw new Error("The invoice upload session was invalid. Please try again.")
	// Expiry is enforced by the server; a phone's clock must not invalidate a valid ticket.
	return ticket as OcrUploadTicket
}

async function postJson(path: string, value: unknown, signal: AbortSignal): Promise<unknown> {
	const body = JSON.stringify(value)
	if (new TextEncoder().encode(body).byteLength > MAX_REQUEST_BODY_BYTES)
		throw new Error("The invoice upload metadata is too long. Shorten the filename and try again.")
	const response = await fetch(path, {
		method: "POST",
		credentials: "same-origin",
		cache: "no-store",
		headers: { "Content-Type": "application/json" },
		body,
		signal,
	})
	const payload: unknown = await response.json().catch(() => null)
	if (!response.ok)
		throw Object.assign(
			new Error(
				ocrErrorMessage(
					payload,
					response.status === 413
						? "Choose an invoice file smaller than 5 MB."
						: "The invoice upload could not be completed. Please try again."
				)
			),
			{ status: response.status }
		)
	return payload
}

/** Bounded JSON requests transport the original bytes; recognition still returns a review only. */
export async function uploadOcrDocument(
	type: SourceDocumentOcrType,
	file: File,
	signal: AbortSignal,
	onProgress?: (progress: OcrUploadProgress) => void
): Promise<unknown> {
	const invalid = validateOcrFile(file)
	if (invalid || file.size > OCR_UPLOAD_MAX_FILE_BYTES)
		throw new Error(invalid || "Choose an invoice file smaller than 5 MB.")
	const controller = new AbortController()
	const cancel = () => controller.abort()
	signal.addEventListener("abort", cancel, { once: true })
	if (signal.aborted) cancel()
	let id: string | null = null
	let processed = false
	const cleaned = new Set<string>()
	const cleanup = (upload: string) => {
		if (cleaned.has(upload)) return
		cleaned.add(upload)
		// The original signal may be aborted. This tiny request must be independent.
		void Promise.resolve()
			.then(() =>
				fetch(`${OCR_UPLOAD_BASE_PATH}/${upload}`, {
					method: "DELETE",
					credentials: "same-origin",
					cache: "no-store",
					keepalive: true,
				})
			)
			.catch(() => {})
	}
	const progress = (value: OcrUploadProgress) => {
		controller.signal.throwIfAborted()
		onProgress?.(value)
	}
	try {
		progress({ phase: "uploading", percent: 0 })
		const bytes = new Uint8Array(await abortable(controller.signal, () => file.arrayBuffer()))
		if (!globalThis.crypto?.subtle)
			throw new Error(
				"Secure invoice upload requires HTTPS or localhost. Please open the secure website."
			)
		const digest = await abortable(controller.signal, () => crypto.subtle.digest("SHA-256", bytes))
		const sha256 = Array.from(new Uint8Array(digest), byte =>
			byte.toString(16).padStart(2, "0")
		).join("")
		const extensions: Record<string, OcrUploadMetadata["contentType"]> = {
			jpg: "image/jpeg",
			jpeg: "image/jpeg",
			png: "image/png",
			tif: "image/tiff",
			tiff: "image/tiff",
			pdf: "application/pdf",
		}
		const mime = file.type.toLowerCase()
		const contentType =
			!mime || mime === "application/octet-stream"
				? extensions[file.name.split(".").at(-1)?.toLowerCase() ?? ""]
				: (mime as OcrUploadMetadata["contentType"])
		if (!contentType) throw new Error("Use a JPEG, PNG, TIFF or single-page PDF.")
		const metadata: OcrUploadMetadata = {
			documentType: type,
			filename: file.name,
			contentType,
			size: file.size,
			sha256,
		}
		controller.signal.throwIfAborted()
		const initialization = postJson(OCR_UPLOAD_BASE_PATH, metadata, controller.signal)
		// An implementation ignoring fetch abort may return a ticket after the dialog closes.
		void initialization.then(
			value => {
				const lateId = uploadId(value)
				if (controller.signal.aborted && lateId) cleanup(lateId)
			},
			() => {}
		)
		const rawTicket = await abortable(controller.signal, () => initialization)
		id = uploadId(rawTicket)
		const ticket = validateTicket(rawTicket, bytes.length)
		const path = `${OCR_UPLOAD_BASE_PATH}/${ticket.uploadId}`
		let highestPercent = 0
		const transferred = (completedBytes: number) => {
			highestPercent = Math.max(highestPercent, Math.floor((completedBytes / bytes.length) * 100))
			progress({ phase: "uploading", percent: highestPercent })
		}
		const streamed = await abortable(controller.signal, () =>
			streamOcrUpload(ticket, bytes, controller.signal, transferred)
		)
		let nextPart = 0,
			completedBytes = 0
		let failure: unknown
		const worker = async () => {
			try {
				while (nextPart < ticket.totalParts) {
					controller.signal.throwIfAborted()
					const index = nextPart++
					const part = bytes.subarray(
						index * ticket.chunkBytes,
						Math.min(bytes.length, (index + 1) * ticket.chunkBytes)
					)
					let binary = ""
					for (const byte of part) binary += String.fromCharCode(byte)
					await abortable(controller.signal, () =>
						postJson(`${path}/parts/${index}`, { data: btoa(binary) }, controller.signal)
					)
					controller.signal.throwIfAborted()
					completedBytes += part.byteLength
					transferred(completedBytes)
				}
			} catch (error) {
				if (!controller.signal.aborted) {
					failure = error
					controller.abort()
				}
				throw error
			}
		}
		if (!streamed)
			await Promise.allSettled(
				Array.from({ length: Math.min(OCR_UPLOAD_CONCURRENCY, ticket.totalParts) }, worker)
			)
		if (failure) throw failure
		controller.signal.throwIfAborted()
		progress({ phase: "reading", percent: 100 })
		const result = await abortable(controller.signal, () =>
			postJson(`${path}/process`, {}, controller.signal)
		)
		processed = true
		return result
	} finally {
		signal.removeEventListener("abort", cancel)
		if (id && !processed) cleanup(id)
	}
}
