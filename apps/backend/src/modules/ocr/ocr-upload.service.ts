import {
	BadRequestException,
	ConflictException,
	HttpException,
	Injectable,
	NotFoundException,
	PayloadTooLargeException,
	type OnModuleDestroy,
	type OnModuleInit,
} from "@nestjs/common"
import { createHash, randomUUID } from "node:crypto"
import { z } from "zod"

import {
	OCR_UPLOAD_CHUNK_BYTES,
	OCR_UPLOAD_DOCUMENT_TYPES,
	OCR_UPLOAD_MAX_BUFFERED_BYTES,
	OCR_UPLOAD_MAX_FILE_BYTES,
	OCR_UPLOAD_MAX_PER_OWNER,
	OCR_UPLOAD_MAX_UPLOADS,
	OCR_UPLOAD_MIME_TYPES,
	OCR_UPLOAD_SOCKET_PARTS_PER_FRAME,
	OCR_UPLOAD_TTL_MS,
	type OcrUploadMetadata,
	type OcrUploadTicket,
} from "@repo/contracts"

import { forgetOcrUploadType, rememberOcrUploadType } from "@/common/security/ocr-document-page"

import { ocrRequestId } from "./ocr-request-id"
import { validateOcrFile } from "./ocr.validation"
import { PaddleOcrService } from "./paddleocr.service"

export interface OcrUploadOwner {
	userId: string
	sessionId: string
	companyId: string
}

interface Upload {
	owner: OcrUploadOwner
	metadata: OcrUploadMetadata
	buffer: Buffer
	parts: Uint8Array
	expiresAt: number
	processing: boolean
	controller: AbortController
}

const metadataSchema = z
	.object({
		documentType: z.enum(OCR_UPLOAD_DOCUMENT_TYPES),
		filename: z
			.string()
			.min(1)
			.max(255)
			.refine(value => value.trim().length > 0 && !/[\u0000-\u001f\u007f]/.test(value)),
		contentType: z.enum(OCR_UPLOAD_MIME_TYPES),
		size: z.number().int().positive(),
		sha256: z
			.string()
			.regex(/^[a-fA-F0-9]{64}$/)
			.transform(value => value.toLowerCase()),
	})
	.strict()
const partSchema = z
	.object({
		data: z
			.string()
			.min(4)
			.max(Math.ceil(OCR_UPLOAD_CHUNK_BYTES / 3) * 4),
	})
	.strict()
const processSchema = z.object({}).strict()

function sameOwner(left: OcrUploadOwner, right: OcrUploadOwner) {
	return (
		left.userId === right.userId &&
		left.sessionId === right.sessionId &&
		left.companyId === right.companyId
	)
}

/** Short-lived original bytes only; this store never writes accounting or storage records. */
@Injectable()
export class OcrUploadService implements OnModuleInit, OnModuleDestroy {
	private readonly uploads = new Map<string, Upload>()
	private reservedBytes = 0
	private timer?: ReturnType<typeof setInterval>

	constructor(private readonly paddleOcrService: PaddleOcrService) {}

	onModuleInit() {
		this.timer = setInterval(() => this.prune(), Math.min(30_000, OCR_UPLOAD_TTL_MS))
		this.timer.unref()
	}

	onModuleDestroy() {
		if (this.timer) clearInterval(this.timer)
		for (const [id, upload] of this.uploads) {
			if (upload.processing) upload.controller.abort()
			else this.release(id, upload)
		}
	}

	private release(id: string, upload: Upload) {
		if (this.uploads.get(id) !== upload) return
		upload.buffer.fill(0)
		upload.parts.fill(0)
		this.uploads.delete(id)
		forgetOcrUploadType(id)
		this.reservedBytes -= upload.metadata.size
	}

	private prune() {
		const now = Date.now()
		for (const [id, upload] of this.uploads) {
			if (upload.expiresAt > now) continue
			// An active analyzer can still be reading these bytes. Abort it, but
			// keep its reservation and buffer until process() finishes unwinding.
			if (upload.processing) upload.controller.abort()
			else this.release(id, upload)
		}
	}

	private owned(owner: OcrUploadOwner, id: string) {
		this.prune()
		const upload = this.uploads.get(id)
		if (!upload || !sameOwner(owner, upload.owner) || upload.expiresAt <= Date.now())
			throw new NotFoundException(
				"The OCR upload is unavailable or expired. Start the upload again."
			)
		return upload
	}

	create(owner: OcrUploadOwner, input: unknown): OcrUploadTicket {
		this.prune()
		const parsed = metadataSchema.safeParse(input)
		if (!parsed.success) throw new BadRequestException("Invalid OCR upload metadata.")
		const metadata = parsed.data
		if (metadata.size > OCR_UPLOAD_MAX_FILE_BYTES)
			throw new PayloadTooLargeException("OCR files must be 5 MB or smaller.")
		const ownedCount = [...this.uploads.values()].filter(upload =>
			sameOwner(upload.owner, owner)
		).length
		if (
			ownedCount >= OCR_UPLOAD_MAX_PER_OWNER ||
			this.uploads.size >= OCR_UPLOAD_MAX_UPLOADS ||
			this.reservedBytes + metadata.size > OCR_UPLOAD_MAX_BUFFERED_BYTES
		)
			throw new HttpException(
				"OCR upload capacity is busy. Cancel an unused scan or try again shortly.",
				429
			)
		const id = randomUUID()
		const totalParts = Math.ceil(metadata.size / OCR_UPLOAD_CHUNK_BYTES)
		const expiresAt = Date.now() + OCR_UPLOAD_TTL_MS
		const buffer = Buffer.alloc(metadata.size)
		this.uploads.set(id, {
			owner: { ...owner },
			metadata,
			buffer,
			parts: new Uint8Array(totalParts),
			expiresAt,
			processing: false,
			controller: new AbortController(),
		})
		this.reservedBytes += metadata.size
		// The page guard reads the type of a part or process request from here.
		rememberOcrUploadType(id, metadata.documentType)
		return {
			uploadId: id,
			chunkBytes: OCR_UPLOAD_CHUNK_BYTES,
			totalParts,
			expiresAt: new Date(expiresAt).toISOString(),
		}
	}

	putPart(owner: OcrUploadOwner, id: string, index: number, input: unknown) {
		const upload = this.owned(owner, id)
		if (upload.processing) throw new ConflictException("The OCR upload is already processing.")
		if (!Number.isSafeInteger(index) || index < 0 || index >= upload.parts.length)
			throw new BadRequestException("Invalid OCR upload part index.")
		const parsed = partSchema.safeParse(input)
		if (
			!parsed.success ||
			!/^[A-Za-z0-9+/]+={0,2}$/.test(parsed.data.data) ||
			parsed.data.data.length % 4 !== 0
		)
			throw new BadRequestException("Invalid OCR upload part encoding.")
		const decoded = Buffer.from(parsed.data.data, "base64")
		try {
			const offset = index * OCR_UPLOAD_CHUNK_BYTES
			const expected = Math.min(OCR_UPLOAD_CHUNK_BYTES, upload.metadata.size - offset)
			if (decoded.length !== expected || decoded.toString("base64") !== parsed.data.data)
				throw new BadRequestException("Invalid OCR upload part length or encoding.")
			if (upload.parts[index]) {
				if (!upload.buffer.subarray(offset, offset + expected).equals(decoded))
					throw new ConflictException("This OCR upload part already contains different bytes.")
			} else {
				decoded.copy(upload.buffer, offset)
				upload.parts[index] = 1
			}
			return { received: true }
		} finally {
			decoded.fill(0)
		}
	}

	/** A bounded socket frame fills the same bitmap used by the HTTP fallback. */
	putBinaryParts(owner: OcrUploadOwner, id: string, index: number, bytes: Buffer) {
		const upload = this.owned(owner, id)
		if (upload.processing) throw new ConflictException("The OCR upload is already processing.")
		if (
			!Number.isSafeInteger(index) ||
			index < 0 ||
			index >= upload.parts.length ||
			index % OCR_UPLOAD_SOCKET_PARTS_PER_FRAME !== 0 ||
			!Buffer.isBuffer(bytes)
		)
			throw new BadRequestException("Invalid OCR scan frame.")
		const offset = index * OCR_UPLOAD_CHUNK_BYTES
		const expected = Math.min(
			OCR_UPLOAD_CHUNK_BYTES * OCR_UPLOAD_SOCKET_PARTS_PER_FRAME,
			upload.metadata.size - offset
		)
		if (bytes.length !== expected) throw new BadRequestException("Invalid OCR scan frame length.")
		// Validate the whole frame before modifying any byte, including partial
		// overlap after a dropped connection and an HTTP/socket retry.
		for (let position = 0; position < bytes.length; position += OCR_UPLOAD_CHUNK_BYTES) {
			const part = index + position / OCR_UPLOAD_CHUNK_BYTES
			const current = bytes.subarray(position, position + OCR_UPLOAD_CHUNK_BYTES)
			if (
				upload.parts[part] &&
				!upload.buffer
					.subarray(offset + position, offset + position + current.length)
					.equals(current)
			)
				throw new ConflictException("This OCR upload part already contains different bytes.")
		}
		bytes.copy(upload.buffer, offset)
		for (let position = 0; position < bytes.length; position += OCR_UPLOAD_CHUNK_BYTES)
			upload.parts[index + position / OCR_UPLOAD_CHUNK_BYTES] = 1
		return { received: true }
	}

	cancel(owner: OcrUploadOwner, id: string) {
		const upload = this.owned(owner, id)
		if (upload.processing) upload.controller.abort()
		else this.release(id, upload)
		return { cancelled: true }
	}

	async process(
		owner: OcrUploadOwner,
		id: string,
		input: unknown,
		signal?: AbortSignal,
		requestId?: string
	) {
		const upload = this.owned(owner, id)
		if (!processSchema.safeParse(input).success)
			throw new BadRequestException("Invalid OCR process request.")
		if (upload.processing) throw new ConflictException("The OCR upload is already processing.")
		if (upload.parts.some(part => part !== 1))
			throw new ConflictException(
				"The OCR upload is incomplete. Upload all parts before processing."
			)
		upload.processing = true
		const cancel = () => upload.controller.abort()
		signal?.addEventListener("abort", cancel, { once: true })
		if (signal?.aborted) cancel()
		try {
			if (upload.controller.signal.aborted)
				throw new HttpException("OCR request was cancelled.", 499)
			if (createHash("sha256").update(upload.buffer).digest("hex") !== upload.metadata.sha256)
				throw new BadRequestException(
					"The OCR upload checksum did not match. Upload the document again."
				)
			const file = {
				fieldname: "file",
				encoding: "7bit",
				originalname: upload.metadata.filename,
				mimetype: upload.metadata.contentType,
				size: upload.metadata.size,
				buffer: upload.buffer,
			} as Express.Multer.File
			validateOcrFile(file)
			const result = await this.paddleOcrService.analyze(
				file,
				upload.metadata.documentType,
				upload.controller.signal,
				ocrRequestId(requestId, id)
			)
			if (upload.controller.signal.aborted)
				throw new HttpException("OCR request was cancelled.", 499)
			return result
		} finally {
			signal?.removeEventListener("abort", cancel)
			this.release(id, upload)
		}
	}
}
