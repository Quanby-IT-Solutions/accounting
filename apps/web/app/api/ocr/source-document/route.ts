import { NextResponse, type NextRequest } from "next/server"
import { randomUUID } from "node:crypto"

import { getApiUrl } from "@/core/lib/utils"
import { getSession } from "@/services/better-auth/auth-server"

export const runtime = "nodejs"

const DOCUMENT_TYPES = new Set([
	"invoices",
	"purchase-invoices",
	"receipts",
	"bank-statements",
	"time-sheets",
])
const MIME_TYPES = new Set(["image/jpeg", "image/png", "image/tiff", "application/pdf"])
const MAX_FILE_SIZE = 5 * 1024 * 1024
const REQUEST_TIMEOUT_MS = 110_000

type OcrStage = "validation" | "session" | "upload" | "backend"

// Session lookup and multipart parsing do not both accept an AbortSignal.
// Racing every stage also bounds implementations that are slow to honour abort.
function withinRequestBudget<T>(signal: AbortSignal, operation: () => Promise<T>): Promise<T> {
	return new Promise((resolve, reject) => {
		const cancel = () => reject(new Error("OCR request stopped."))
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

export async function POST(request: NextRequest) {
	const id = randomUUID()
	const started = performance.now()
	console.info(JSON.stringify({ id, stage: "start", status: 0, durationMs: 0 }))
	let stage: OcrStage = "validation"
	let stageStarted = started
	let responseStatus = 500
	let interrupted: "cancelled" | "timeout" | null = null
	const controller = new AbortController()
	const interrupt = (reason: "cancelled" | "timeout") => {
		if (interrupted) return
		interrupted = reason
		controller.abort()
	}
	const cancel = () => interrupt("cancelled")
	request.signal.addEventListener("abort", cancel, { once: true })
	if (request.signal.aborted) cancel()
	const timeout = setTimeout(() => interrupt("timeout"), REQUEST_TIMEOUT_MS)
	const log = (loggedStage: string, status: number, since: number) => {
		console.info(
			JSON.stringify({
				id,
				stage: loggedStage,
				status,
				durationMs: Math.round(performance.now() - since),
			})
		)
	}
	const finish = (response: NextResponse) => {
		responseStatus = response.status
		response.headers.set("X-OCR-Request-Id", id)
		log(stage, response.status, stageStarted)
		return response
	}
	const errorResponse = (error: string, status: number) =>
		finish(NextResponse.json({ error }, { status }))

	try {
		controller.signal.throwIfAborted()
		const type = request.nextUrl.searchParams.get("type") ?? ""
		if (!DOCUMENT_TYPES.has(type)) return errorResponse("Unsupported source document type.", 400)
		stage = "session"
		stageStarted = performance.now()
		const session = await withinRequestBudget(controller.signal, () => getSession())
		if (!session?.user?.id) return errorResponse("Sign in before scanning a document.", 401)
		log(stage, 200, stageStarted)
		stage = "upload"
		stageStarted = performance.now()
		if (!request.headers.get("content-type")?.toLowerCase().startsWith("multipart/form-data;")) {
			return errorResponse("Upload the scan as multipart form data.", 415)
		}
		const contentLength = Number(request.headers.get("content-length"))
		if (contentLength > MAX_FILE_SIZE + 64 * 1024)
			return errorResponse("OCR files must be 5 MB or smaller.", 413)
		let formData: FormData
		let exceededLimit = false
		try {
			let receivedBytes = 0
			const boundedBody = request.body?.pipeThrough(
				new TransformStream<Uint8Array, Uint8Array>({
					transform(chunk, streamController) {
						receivedBytes += chunk.byteLength
						if (receivedBytes > MAX_FILE_SIZE + 64 * 1024) {
							exceededLimit = true
							throw new Error("Upload size limit exceeded")
						}
						streamController.enqueue(chunk)
					},
				}),
				{ signal: controller.signal }
			)
			formData = await withinRequestBudget(controller.signal, () =>
				new Response(boundedBody, {
					headers: { "content-type": request.headers.get("content-type")! },
				}).formData()
			)
		} catch (error) {
			if (controller.signal.aborted) throw error
			return errorResponse(
				exceededLimit
					? "OCR files must be 5 MB or smaller."
					: "The scan upload could not be read. Choose the file again.",
				exceededLimit ? 413 : 400
			)
		}
		const files = formData.getAll("file")
		const file = files[0]
		if (
			files.length !== 1 ||
			!(file instanceof File) ||
			file.size === 0 ||
			[...formData.keys()].some(key => key !== "file")
		) {
			return errorResponse("Choose one non-empty source document file.", 400)
		}
		if (file.size > MAX_FILE_SIZE) return errorResponse("OCR files must be 5 MB or smaller.", 413)
		const extension = file.name.split(".").at(-1)?.toLowerCase()
		const extensionMimeTypes: Record<string, string> = {
			jpg: "image/jpeg",
			jpeg: "image/jpeg",
			png: "image/png",
			tif: "image/tiff",
			tiff: "image/tiff",
			pdf: "application/pdf",
		}
		const contentType =
			!file.type || file.type === "application/octet-stream"
				? (extensionMimeTypes[extension ?? ""] ?? file.type)
				: file.type
		if (!MIME_TYPES.has(contentType))
			return errorResponse("OCR supports JPEG, PNG, TIFF, and single-page PDF files.", 415)
		if (contentType !== file.type) {
			// Fill missing transport metadata; the backend validates the file signature.
			formData.set(
				"file",
				new File([file], file.name, { type: contentType, lastModified: file.lastModified })
			)
		}
		log(stage, 200, stageStarted)
		stage = "backend"
		stageStarted = performance.now()
		const response = await withinRequestBudget(controller.signal, () =>
			fetch(`${getApiUrl()}/ocr/source-document?type=${encodeURIComponent(type)}`, {
				method: "POST",
				headers: {
					"cookie": request.headers.get("cookie") ?? "",
					"x-ocr-request-id": id,
					...(request.headers.has("x-workspace-branch-id")
						? { "x-workspace-branch-id": request.headers.get("x-workspace-branch-id")! }
						: {}),
					...(request.headers.has("x-workspace-company-id")
						? { "x-workspace-company-id": request.headers.get("x-workspace-company-id")! }
						: {}),
					...(request.headers.has("x-workspace-user-id")
						? { "x-workspace-user-id": request.headers.get("x-workspace-user-id")! }
						: {}),
				},
				body: formData,
				cache: "no-store",
				signal: controller.signal,
			})
		)
		const body = await withinRequestBudget(controller.signal, () => response.text())
		return finish(
			new NextResponse(body, {
				status: response.status,
				headers: { "Content-Type": response.headers.get("Content-Type") ?? "application/json" },
			})
		)
	} catch {
		if (interrupted === "cancelled") return errorResponse("Scanning was cancelled.", 499)
		if (interrupted === "timeout") {
			const messages: Record<OcrStage, string> = {
				validation: "OCR timed out. Please try scanning again.",
				session: "OCR timed out while verifying your sign-in. Please try scanning again.",
				upload: "The scan upload timed out. Check your connection and choose the file again.",
				backend:
					"OCR timed out while reading the document. Try a smaller, clearer single-page image.",
			}
			return errorResponse(messages[stage], 504)
		}
		return errorResponse(
			stage === "session"
				? "Sign-in verification is temporarily unavailable. Please try scanning again."
				: "The OCR service is unavailable. Try again or enter the document manually.",
			stage === "session" ? 503 : 502
		)
	} finally {
		clearTimeout(timeout)
		request.signal.removeEventListener("abort", cancel)
		if (controller.signal.aborted && request.body && !request.body.locked) {
			void request.body.cancel().catch(() => {})
		}
		log("complete", responseStatus, started)
	}
}
