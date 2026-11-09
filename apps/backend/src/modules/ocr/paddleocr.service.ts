import {
	BadGatewayException,
	BadRequestException,
	GatewayTimeoutException,
	HttpException,
	Injectable,
	Logger,
	ServiceUnavailableException,
} from "@nestjs/common"
import { ConfigService } from "@nestjs/config"
import { z } from "zod"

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

async function workerFailureCode(response: Response): Promise<string | undefined> {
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
		return body &&
			typeof body === "object" &&
			"code" in body &&
			body.code === "image_ocr_unavailable"
			? body.code
			: undefined
	} catch {
		return undefined
	} finally {
		reader.releaseLock()
	}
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
		signal?: AbortSignal
	): Promise<SourceDocumentOcrResult> {
		if (!OCR_DOCUMENT_TYPES.has(documentType))
			throw new BadRequestException("Unsupported source document type.")
		validateOcrFile(file)
		const configuration = this.workerConfiguration()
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
					Accept: "application/json",
					...(configuration.token ? { Authorization: `Bearer ${configuration.token}` } : {}),
				},
				body: form,
				signal: controller.signal,
				redirect: "error",
			})
			if (!response.ok) {
				if (response.status === 503) {
					const code = await workerFailureCode(response)
					throw new ServiceUnavailableException(
						code === "image_ocr_unavailable"
							? "Image OCR is unavailable on this computer. Upload the original PDF or ask your administrator to start the OCR image service."
							: "The OCR worker is starting or unavailable. Wait a moment and scan again."
					)
				}
				await response.body?.cancel()
				if ([400, 413, 415, 422].includes(response.status)) {
					throw new BadRequestException(
						"The scan could not be read. Use a clear JPEG, PNG, TIFF or single-page PDF, 5 MB or smaller."
					)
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
					throw new ServiceUnavailableException("OCR is busy. Wait a moment and scan again.")
				throw new BadGatewayException(
					"The OCR worker could not process the document. Try again or enter it manually."
				)
			}
			const recognition = await readWorkerResponse(response)
			const result = parsePaddleOcrResult(recognition, documentType)
			if (
				!result.extractedText.trim() &&
				!Object.values(result.fields).some(field => field.value?.trim()) &&
				!result.tables.some(table => table.rows.length)
			) {
				throw new BadRequestException(
					"No readable text was found. Retake a clear, well-lit photo of one page or enter the document manually."
				)
			}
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
			if (signal?.aborted) throw new HttpException("OCR request was cancelled.", 499)
			if (
				controller.signal.aborted ||
				(error instanceof Error && ["AbortError", "TimeoutError"].includes(error.name))
			) {
				throw new GatewayTimeoutException(
					"OCR timed out. Try a smaller, clearer single-page image."
				)
			}
			if (error instanceof HttpException) throw error
			this.logger.warn("The local OCR worker request failed.")
			throw new ServiceUnavailableException(
				"The local OCR worker is unavailable. Ask the administrator to start the PaddleOCR service, or enter the document manually."
			)
		} finally {
			clearTimeout(timer)
			signal?.removeEventListener("abort", cancel)
		}
	}
}
