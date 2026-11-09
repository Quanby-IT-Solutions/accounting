import { NextResponse, type NextRequest } from "next/server"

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

export async function POST(request: NextRequest) {
	const type = request.nextUrl.searchParams.get("type") ?? ""
	if (!DOCUMENT_TYPES.has(type))
		return NextResponse.json({ error: "Unsupported source document type." }, { status: 400 })
	const session = await getSession()
	if (!session?.user?.id)
		return NextResponse.json({ error: "Sign in before scanning a document." }, { status: 401 })
	if (!request.headers.get("content-type")?.toLowerCase().startsWith("multipart/form-data;")) {
		return NextResponse.json({ error: "Upload the scan as multipart form data." }, { status: 415 })
	}
	const contentLength = Number(request.headers.get("content-length"))
	if (contentLength > MAX_FILE_SIZE + 64 * 1024)
		return NextResponse.json({ error: "OCR files must be 5 MB or smaller." }, { status: 413 })
	let formData: FormData
	let exceededLimit = false
	try {
		let receivedBytes = 0
		const boundedBody = request.body?.pipeThrough(
			new TransformStream<Uint8Array, Uint8Array>({
				transform(chunk, controller) {
					receivedBytes += chunk.byteLength
					if (receivedBytes > MAX_FILE_SIZE + 64 * 1024) {
						exceededLimit = true
						throw new Error("Upload size limit exceeded")
					}
					controller.enqueue(chunk)
				},
			})
		)
		formData = await new Response(boundedBody, {
			headers: { "content-type": request.headers.get("content-type")! },
		}).formData()
	} catch {
		return NextResponse.json(
			{
				error: exceededLimit
					? "OCR files must be 5 MB or smaller."
					: "The scan upload could not be read. Choose the file again.",
			},
			{ status: exceededLimit ? 413 : 400 }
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
		return NextResponse.json(
			{ error: "Choose one non-empty source document file." },
			{ status: 400 }
		)
	}
	if (file.size > MAX_FILE_SIZE)
		return NextResponse.json({ error: "OCR files must be 5 MB or smaller." }, { status: 413 })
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
		return NextResponse.json(
			{ error: "OCR supports JPEG, PNG, TIFF, and single-page PDF files." },
			{ status: 415 }
		)
	if (contentType !== file.type) {
		// Only fill in missing transport metadata. The backend still validates the actual file signature.
		formData.set(
			"file",
			new File([file], file.name, { type: contentType, lastModified: file.lastModified })
		)
	}
	const controller = new AbortController()
	const abortUpload = () => controller.abort()
	request.signal.addEventListener("abort", abortUpload, { once: true })
	if (request.signal.aborted) controller.abort()
	let timedOut = false
	const timeout = setTimeout(() => {
		timedOut = true
		controller.abort()
	}, 110000)
	try {
		const response = await fetch(
			`${getApiUrl()}/ocr/source-document?type=${encodeURIComponent(type)}`,
			{
				method: "POST",
				headers: {
					cookie: request.headers.get("cookie") ?? "",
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
			}
		)
		const body = await response.text()
		return new NextResponse(body, {
			status: response.status,
			headers: { "Content-Type": response.headers.get("Content-Type") ?? "application/json" },
		})
	} catch {
		if (request.signal.aborted)
			return NextResponse.json({ error: "Scanning was cancelled." }, { status: 499 })
		return NextResponse.json(
			{
				error: timedOut
					? "OCR timed out. Try a smaller, clearer single-page image."
					: "The OCR service is unavailable. Try again or enter the document manually.",
			},
			{ status: timedOut ? 504 : 502 }
		)
	} finally {
		clearTimeout(timeout)
		request.signal.removeEventListener("abort", abortUpload)
	}
}
