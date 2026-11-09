import {
	BadGatewayException,
	BadRequestException,
	GatewayTimeoutException,
	HttpException,
	Injectable,
	Logger,
	PayloadTooLargeException,
	ServiceUnavailableException,
	UnprocessableEntityException,
	UnsupportedMediaTypeException,
} from "@nestjs/common"
import { ConfigService } from "@nestjs/config"
import { z } from "zod"

import { ocrRequestId } from "./ocr-request-id"
import type { SourceDocumentOcrResult, SourceDocumentOcrType } from "./ocr.types"
import { OCR_DOCUMENT_TYPES, validateOcrFile } from "./ocr.validation"
import { parsePaddleOcrResult } from "./paddleocr-extractor"
import type { PaddleOcrResponse } from "./paddleocr.types"

const MAX_RESPONSE_BYTES = 8 * 1024 * 1024
const MAX_TEXT_CHARACTERS = 2_000_000
const point = z.tuple([z.number().finite().nonnegative(), z.number().finite().nonnegative()])

const workerResponseSchema = z
	.object({
		schemaVersion: z.literal(1),
		engine: z.literal("paddleocr"),
		extractionMethod: z.enum(["pdf-text", "paddleocr"]).optional(),
		width: z.number().int().positive().max(50_000),
		height: z.number().int().positive().max(50_000),
		lines: z
			.array(
				z
					.object({
						text: z.string().max(4096),
						confidence: z.number().finite().min(0).max(1),
						box: z.tuple([point, point, point, point]),
					})
					.strict()
			)
			.max(5000),
		warnings: z.array(z.string().max(1000)).max(20),
	})
	.strict()
	.superRefine((value, context) => {
		if (value.lines.reduce((count, line) => count + line.text.length, 0) > MAX_TEXT_CHARACTERS) {
			context.addIssue({
				code: "custom",
				message: "The recognized text exceeds the response limit.",
			})
		}
		for (const [index, line] of value.lines.entries()) {
			if (line.box.some(([x, y]) => x > value.width || y > value.height)) {
				context.addIssue({
					code: "custom",
					path: ["lines", index, "box"],
					message: "Invalid bounds.",
				})
			}
		}
	})

async function readWorkerResponse(response: Response): Promise<PaddleOcrResponse> {
	const declaredLength = response.headers.get("content-length")
	if (declaredLength && Number(declaredLength) > MAX_RESPONSE_BYTES) {
		await response.body?.cancel()
		throw new BadGatewayException("The OCR worker returned too much data. Scan one page at a time.")
	}
	if (!response.headers.get("content-type")?.toLowerCase().includes("application/json")) {
		await response.body?.cancel()
		throw new BadGatewayException(
			"The OCR worker returned an unsupported response. Contact the administrator."
		)
	}
	if (!response.body) throw new BadGatewayException("The OCR worker returned an empty response.")
	const reader = response.body.getReader()
	const chunks: Uint8Array[] = []
	let length = 0
	try {
		while (true) {
			const chunk = await reader.read()
			if (chunk.done) break
			length += chunk.value.byteLength
			if (length > MAX_RESPONSE_BYTES) {
				await reader.cancel()
				throw new BadGatewayException(
					"The OCR worker returned too much data. Scan one page at a time."
				)
			}
			chunks.push(chunk.value)
		}
	} finally {
		reader.releaseLock()
	}
	let raw: unknown
	try {
		raw = JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(Buffer.concat(chunks)))
	} catch {
		throw new BadGatewayException(
			"The OCR worker returned an unreadable response. Contact the administrator."
		)
	}
	const parsed = workerResponseSchema.safeParse(raw)
	if (!parsed.success) {
		throw new BadGatewayException(
			"The OCR worker returned invalid recognition data. Contact the administrator."
		)
	}
	return parsed.data
}

type WorkerFailureCode = "image_ocr_unavailable" | "no_readable_text" | "single_page_required"

async function workerFailureCode(response: Response): Promise<WorkerFailureCode | undefined> {
	if (!response.body) return undefined
	const reader = response.body.getReader()
	const chunks: Uint8Array[] = []
	let length = 0
	try {
		while (true) {
			const chunk = await reader.read()
			if (chunk.done) break
			length += chunk.value.byteLength
			if (length > 4096) {
				await reader.cancel()
				return undefined
			}
			chunks.push(chunk.value)
		}
		const body: unknown = JSON.parse(Buffer.concat(chunks).toString("utf8"))
		if (!body || typeof body !== "object" || Array.isArray(body)) return undefined
		const { code, detail } = body as Record<string, unknown>
		if (
			code === "image_ocr_unavailable" ||
			code === "no_readable_text" ||
			code === "single_page_required"
		)
			return code
		// Older workers return fixed validation details instead of codes. Match
		// only known literals; never return worker text or native diagnostics.
		if (detail === "No readable text was found. Upload a clearer image.") return "no_readable_text"
		if (
			detail === "Upload a single-page PDF or an image of one invoice." ||
			detail === "Upload a single-page image of one invoice."
		)
			return "single_page_required"
		return undefined
	} catch {
		return undefined
	} finally {
		reader.releaseLock()
	}
}

function unreadableTextError() {
	return new UnprocessableEntityException({
		statusCode: 422,
		code: "OCR_NO_READABLE_TEXT",
		message:
			"No readable text was found. Retake a sharp, well-lit photo of one page or upload the original PDF.",
	})
}

@Injectable()
export class PaddleOcrService {
	private readonly logger = new Logger(PaddleOcrService.name)

	constructor(private readonly configService: ConfigService) {}

	private workerConfiguration() {
		const rawUrl = this.configService.get<string>("PADDLEOCR_URL") || "http://127.0.0.1:8001"
		let url: URL
		try {
			url = new URL(rawUrl)
		} catch {
			throw new ServiceUnavailableException(
				"The OCR worker URL is invalid. Contact the administrator."
			)
		}
		if (
			!["http:", "https:"].includes(url.protocol) ||
			url.username ||
			url.password ||
			url.search ||
			url.hash
		) {
			throw new ServiceUnavailableException(
				"The OCR worker URL is invalid. Contact the administrator."
			)
		}
		const token = this.configService.get<string>("PADDLEOCR_TOKEN")?.trim() || ""
		if (
			(this.configService.get<string>("NODE_ENV") === "production" || token.length > 0) &&
			token.length < 32
		) {
			throw new ServiceUnavailableException(
				"The private OCR worker token is not configured. Contact the administrator."
			)
		}
		const timeoutMs = Number(
			this.configService.get<string | number>("PADDLEOCR_TIMEOUT_MS") ?? 90_000
		)
		if (!Number.isInteger(timeoutMs) || timeoutMs < 1000 || timeoutMs > 100_000) {
			throw new ServiceUnavailableException(
				"The OCR worker timeout is invalid. Contact the administrator."
			)
		}
		return { endpoint: `${url.toString().replace(/\/$/, "")}/recognize`, token, timeoutMs }
	}

	async analyze(
		file: Express.Multer.File,
		documentType: SourceDocumentOcrType,
		signal?: AbortSignal,
		requestId?: string
	): Promise<SourceDocumentOcrResult> {
		if (!OCR_DOCUMENT_TYPES.has(documentType))
			throw new BadRequestException("Unsupported source document type.")
		validateOcrFile(file)
		const configuration = this.workerConfiguration()
		const scanId = ocrRequestId(requestId)
		const started = performance.now()
		let stage = "worker"
		let outcome = "error"
		let status = 503
		let workerStatus: number | null = null
		this.logger.log(
			JSON.stringify({
				event: "ocr.request.start",
				requestId: scanId,
				stage,
				bytes: file.buffer.length,
			})
		)
		const controller = new AbortController()
		const cancel = () => controller.abort()
		signal?.addEventListener("abort", cancel, { once: true })
		if (signal?.aborted) cancel()
		const timer = setTimeout(() => controller.abort(), configuration.timeoutMs)
		try {
			if (signal?.aborted) throw new HttpException("OCR request was cancelled.", 499)
			const form = new FormData()
			const extensions: Record<string, string> = {
				"image/jpeg": "jpg",
				"image/png": "png",
				"image/tiff": "tiff",
				"application/pdf": "pdf",
			}
			form.append(
				"file",
				new Blob([new Uint8Array(file.buffer)], { type: file.mimetype }),
				`scan.${extensions[file.mimetype]}`
			)
			const response = await fetch(configuration.endpoint, {
				method: "POST",
				headers: {
					"Accept": "application/json",
					"x-ocr-request-id": scanId,
					...(configuration.token ? { Authorization: `Bearer ${configuration.token}` } : {}),
				},
				body: form,
				signal: controller.signal,
				redirect: "error",
			})
			workerStatus = response.status
			if (!response.ok) {
				if (response.status === 413) {
					await response.body?.cancel()
					throw new PayloadTooLargeException({
						statusCode: 413,
						code: "OCR_PROCESSING_SIZE_EXCEEDED",
						message:
							"The image or PDF exceeds the OCR processing limit. Use one page with fewer pixels, 5 MB or smaller.",
					})
				}
				if (response.status === 422) {
					const code = await workerFailureCode(response)
					if (code === "no_readable_text") throw unreadableTextError()
					throw new UnprocessableEntityException({
						statusCode: 422,
						code:
							code === "single_page_required" ? "OCR_SINGLE_PAGE_REQUIRED" : "OCR_INVALID_DOCUMENT",
						message:
							code === "single_page_required"
								? "OCR accepts one page at a time. Split the document or upload a photo of one page."
								: "The scan could not be opened. Upload a valid JPEG, PNG, TIFF or unencrypted single-page PDF.",
					})
				}
				if (response.status === 503) {
					const code = await workerFailureCode(response)
					throw new ServiceUnavailableException(
						code === "image_ocr_unavailable"
							? "Image OCR is unavailable on this computer. Upload the original PDF or ask your administrator to start the OCR image service."
							: "The OCR worker is starting or unavailable. Wait a moment and scan again."
					)
				}
				await response.body?.cancel()
				if (response.status === 400) {
					throw new BadRequestException({
						statusCode: 400,
						code: "OCR_INVALID_UPLOAD",
						message:
							"The scan upload could not be read. Choose one JPEG, PNG, TIFF or single-page PDF and try again.",
					})
				}
				if (response.status === 415) {
					throw new UnsupportedMediaTypeException({
						statusCode: 415,
						code: "OCR_UNSUPPORTED_FILE_TYPE",
						message: "OCR supports JPEG, PNG, TIFF and single-page PDF files.",
					})
				}
				if ([401, 403].includes(response.status))
					throw new ServiceUnavailableException(
						"The private OCR worker could not authenticate. Contact the administrator."
					)
				if ([408, 504].includes(response.status))
					throw new GatewayTimeoutException(
						"OCR timed out. Try a smaller, clearer single-page image."
					)
				if (response.status === 429)
					throw new HttpException("OCR is busy. Wait a moment and scan again.", 429)
				throw new BadGatewayException(
					"The OCR worker could not process the document. Try again or enter it manually."
				)
			}
			stage = "response"
			const recognition = await readWorkerResponse(response)
			stage = "parse"
			const result = parsePaddleOcrResult(recognition, documentType)
			if (
				!result.extractedText.trim() &&
				!Object.values(result.fields).some(field => field.value?.trim()) &&
				!result.tables.some(table => table.rows.length)
			) {
				throw unreadableTextError()
			}
			outcome = "success"
			status = 200
			return {
				documentType,
				...(recognition.extractionMethod ? { extractionMethod: recognition.extractionMethod } : {}),
				sourceFile: {
					name: file.originalname,
					contentType: file.mimetype,
					size: file.buffer.length,
					key: "",
				},
				...result,
			}
		} catch (error) {
			if (signal?.aborted) {
				outcome = "cancelled"
				status = 499
				throw new HttpException("OCR request was cancelled.", 499)
			}
			if (
				controller.signal.aborted ||
				(error instanceof Error && ["AbortError", "TimeoutError"].includes(error.name))
			) {
				outcome = "timeout"
				status = 504
				throw new GatewayTimeoutException(
					"OCR timed out. Try a smaller, clearer single-page image."
				)
			}
			if (error instanceof HttpException) {
				status = error.getStatus()
				outcome = status === 504 ? "timeout" : status === 429 ? "busy" : "error"
				throw error
			}
			this.logger.warn("The local OCR worker request failed.")
			throw new ServiceUnavailableException(
				"The local OCR worker is unavailable. Ask the administrator to start the PaddleOCR service, or enter the document manually."
			)
		} finally {
			clearTimeout(timer)
			signal?.removeEventListener("abort", cancel)
			this.logger.log(
				JSON.stringify({
					event: "ocr.request.complete",
					requestId: scanId,
					stage,
					outcome,
					status,
					workerStatus,
					durationMs: Math.max(0, Math.round(performance.now() - started)),
				})
			)
		}
	}
}
