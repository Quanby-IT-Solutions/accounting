import {
	BadRequestException,
	ConflictException,
	HttpException,
	NotFoundException,
	PayloadTooLargeException,
} from "@nestjs/common"
import { createHash } from "node:crypto"

import {
	OCR_UPLOAD_CHUNK_BYTES,
	OCR_UPLOAD_MAX_FILE_BYTES,
	OCR_UPLOAD_SOCKET_PARTS_PER_FRAME,
	OCR_UPLOAD_TTL_MS,
} from "@repo/contracts"

import { OcrUploadService, type OcrUploadOwner } from "./ocr-upload.service"
import type { PaddleOcrService } from "./paddleocr.service"

jest.mock("@repo/contracts", () =>
	jest.requireActual("../../../../../packages/contracts/src/ocr-upload")
)

const owner: OcrUploadOwner = { userId: "actor", sessionId: "session", companyId: "company" }
const png = Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), Buffer.alloc(83401, 42)])
const hash = (buffer: Buffer) => createHash("sha256").update(buffer).digest("hex")
const metadata = (buffer = png) => ({
	documentType: "invoices",
	filename: "original invoice.png",
	contentType: "image/png",
	size: buffer.length,
	sha256: hash(buffer),
})
const status = (code: number) => expect.objectContaining({ status: code })

describe("OcrUploadService original-byte transport", () => {
	let analyze: jest.Mock
	let service: OcrUploadService
	beforeEach(() => {
		analyze = jest.fn().mockResolvedValue({ documentType: "invoices", fields: {} })
		service = new OcrUploadService({ analyze } as unknown as PaddleOcrService)
	})
	afterEach(() => {
		service.onModuleDestroy()
		jest.restoreAllMocks()
		jest.useRealTimers()
	})

	function complete(bytes = png, actor = owner, overrides = {}) {
		const ticket = service.create(actor, { ...metadata(bytes), ...overrides })
		for (let index = ticket.totalParts - 1; index >= 0; index--)
			service.putPart(actor, ticket.uploadId, index, {
				data: bytes
					.subarray(index * ticket.chunkBytes, (index + 1) * ticket.chunkBytes)
					.toString("base64"),
			})
		return ticket
	}

	it("reassembles out-of-order canonical parts exactly before existing analysis and clears bytes afterwards", async () => {
		const ticket = complete()
		expect(ticket).toEqual({
			uploadId: expect.any(String),
			chunkBytes: 3072,
			totalParts: Math.ceil(png.length / 3072),
			expiresAt: expect.any(String),
		})
		expect(Date.parse(ticket.expiresAt) - Date.now()).toBeGreaterThan(OCR_UPLOAD_TTL_MS - 1000)
		service.putPart(owner, ticket.uploadId, 0, {
			data: png.subarray(0, ticket.chunkBytes).toString("base64"),
		})
		let sharedBuffer: Buffer | undefined
		analyze.mockImplementation((file: Express.Multer.File, type, signal, requestId) => {
			expect(file.buffer.equals(png)).toBe(true)
			expect(file.originalname).toBe("original invoice.png")
			expect(file.mimetype).toBe("image/png")
			expect(file.size).toBe(png.length)
			expect(type).toBe("invoices")
			expect(signal).toBeInstanceOf(AbortSignal)
			expect(requestId).toBe("be2b8735-3e95-491c-b432-adf28368e146")
			sharedBuffer = file.buffer
			return { exact: true }
		})
		await expect(
			service.process(owner, ticket.uploadId, {}, undefined, "be2b8735-3e95-491c-b432-adf28368e146")
		).resolves.toEqual({ exact: true })
		expect(sharedBuffer?.every(byte => byte === 0)).toBe(true)
		expect(() => service.cancel(owner, ticket.uploadId)).toThrow(NotFoundException)
		expect(analyze).toHaveBeenCalledTimes(1)
	})

	it.each(["purchase-invoices", "receipts", "bank-statements", "time-sheets"])(
		"keeps the existing %s analyzer type",
		async documentType => {
			const ticket = complete(png, owner, { documentType })
			await service.process(owner, ticket.uploadId, {})
			expect(analyze.mock.calls[0]?.[1]).toBe(documentType)
			expect(analyze.mock.calls[0]?.[3]).toBe(ticket.uploadId)
		}
	)

	it("reassembles binary frames and HTTP retries through the same original-byte bitmap", async () => {
		const ticket = service.create(owner, metadata())
		const frameBytes = OCR_UPLOAD_SOCKET_PARTS_PER_FRAME * OCR_UPLOAD_CHUNK_BYTES
		service.putPart(owner, ticket.uploadId, 0, { data: png.subarray(0, 3072).toString("base64") })
		for (let offset = frameBytes; offset < png.length; offset += frameBytes)
			service.putBinaryParts(
				owner,
				ticket.uploadId,
				offset / 3072,
				png.subarray(offset, offset + frameBytes)
			)
		service.putBinaryParts(owner, ticket.uploadId, 0, png.subarray(0, frameBytes))
		// A lost acknowledgement can safely replay the same binary or HTTP part.
		service.putBinaryParts(owner, ticket.uploadId, 0, png.subarray(0, frameBytes))
		service.putPart(owner, ticket.uploadId, 2, {
			data: png.subarray(6144, 9216).toString("base64"),
		})
		analyze.mockImplementation((file: Express.Multer.File) => {
			expect(file.buffer.equals(png)).toBe(true)
			return { exact: true }
		})
		await expect(service.process(owner, ticket.uploadId, {})).resolves.toEqual({ exact: true })
		expect(analyze).toHaveBeenCalledTimes(1)
	})

	it("rejects a conflicting binary frame atomically without replacing prior bytes or filling new parts", () => {
		const ticket = service.create(owner, metadata())
		service.putPart(owner, ticket.uploadId, 2, {
			data: png.subarray(6144, 9216).toString("base64"),
		})
		const wrong = Buffer.from(png.subarray(0, 12288))
		wrong[6144] = wrong[6144]! ^ 1
		expect(() => service.putBinaryParts(owner, ticket.uploadId, 0, wrong)).toThrow(
			ConflictException
		)
		const stored = (service as any).uploads.get(ticket.uploadId)
		expect(stored.parts[0]).toBe(0)
		expect(stored.parts[1]).toBe(0)
		expect(stored.parts[2]).toBe(1)
		expect(stored.buffer.subarray(6144, 9216).equals(png.subarray(6144, 9216))).toBe(true)
	})

	it.each([
		[-1, Buffer.alloc(12288)],
		[1, Buffer.alloc(12288)],
		[0.5, Buffer.alloc(12288)],
		[32, Buffer.alloc(12288)],
		[0, Buffer.alloc(12287)],
		[0, Buffer.alloc(12289)],
		[24, Buffer.alloc(12288)],
	])("bounds binary frame alignment, length and final remainder (%s)", (index, bytes) => {
		const ticket = service.create(owner, metadata())
		expect(() =>
			service.putBinaryParts(owner, ticket.uploadId, index as number, bytes as Buffer)
		).toThrow(BadRequestException)
	})

	it.each([
		{ ...owner, userId: "other-user" },
		{ ...owner, sessionId: "other-session" },
		{ ...owner, companyId: "other-company" },
	])("protects binary frames with all three owner dimensions (%j)", foreign => {
		const ticket = service.create(owner, metadata())
		expect(() =>
			service.putBinaryParts(foreign, ticket.uploadId, 0, png.subarray(0, 12288))
		).toThrow(NotFoundException)
	})

	it("does not allow binary frames to mutate a processing upload", async () => {
		const ticket = complete()
		let finish!: (value: unknown) => void
		analyze.mockReturnValue(
			new Promise(resolve => {
				finish = resolve
			})
		)
		const pending = service.process(owner, ticket.uploadId, {})
		expect(() => service.putBinaryParts(owner, ticket.uploadId, 0, png.subarray(0, 12288))).toThrow(
			ConflictException
		)
		finish({ done: true })
		await pending
	})

	it.each([
		{ documentType: "anything" },
		{ contentType: "text/html" },
		{ filename: "" },
		{ filename: "x".repeat(256) },
		{ filename: "bad\nname" },
		{ size: 0 },
		{ size: -1 },
		{ size: 1.5 },
		{ sha256: "not-a-hash" },
		{ companyId: "spoof" },
	])("rejects invalid metadata before reservation: %j", change => {
		expect(() => service.create(owner, { ...metadata(), ...change })).toThrow(BadRequestException)
		expect(analyze).not.toHaveBeenCalled()
	})

	it("preserves the 5MB limit including preallocation", () => {
		expect(() =>
			service.create(owner, { ...metadata(), size: OCR_UPLOAD_MAX_FILE_BYTES + 1 })
		).toThrow(PayloadTooLargeException)
		expect(
			service.create(owner, { ...metadata(), size: OCR_UPLOAD_MAX_FILE_BYTES }).totalParts
		).toBe(Math.ceil(OCR_UPLOAD_MAX_FILE_BYTES / OCR_UPLOAD_CHUNK_BYTES))
	})

	it.each(["userId", "sessionId", "companyId"] as const)(
		"hides tickets from a different %s and denies every operation",
		async field => {
			const ticket = complete()
			const foreign = { ...owner, [field]: "foreign" }
			expect(() => service.putPart(foreign, ticket.uploadId, 0, { data: "AAAA" })).toThrow(
				NotFoundException
			)
			expect(() => service.cancel(foreign, ticket.uploadId)).toThrow(NotFoundException)
			await expect(service.process(foreign, ticket.uploadId, {})).rejects.toBeInstanceOf(
				NotFoundException
			)
			expect(analyze).not.toHaveBeenCalled()
			await expect(service.process(owner, ticket.uploadId, {})).resolves.toBeDefined()
		}
	)

	it("hides unknown tickets and requires all parts without destroying an incomplete upload", async () => {
		expect(() => service.cancel(owner, "unknown")).toThrow(NotFoundException)
		const ticket = service.create(owner, metadata())
		await expect(service.process(owner, ticket.uploadId, {})).rejects.toBeInstanceOf(
			ConflictException
		)
		expect(analyze).not.toHaveBeenCalled()
		for (let index = 0; index < ticket.totalParts; index++)
			service.putPart(owner, ticket.uploadId, index, {
				data: png
					.subarray(index * ticket.chunkBytes, (index + 1) * ticket.chunkBytes)
					.toString("base64"),
			})
		await expect(service.process(owner, ticket.uploadId, {})).resolves.toBeDefined()
	})

	it.each([-1, 28, 0.5, Number.NaN, Number.MAX_SAFE_INTEGER + 1])(
		"rejects invalid/out-of-bounds part index %s",
		index => {
			const ticket = service.create(owner, metadata())
			expect(() => service.putPart(owner, ticket.uploadId, index, { data: "AAAA" })).toThrow(
				BadRequestException
			)
		}
	)

	it.each(["a", "AAAA\n", "____", "AB==", "AAAA=", "A".repeat(4100), ""])(
		"rejects noncanonical or unbounded base64 %j",
		data => {
			const ticket = service.create(owner, { ...metadata(), size: 1 })
			expect(() => service.putPart(owner, ticket.uploadId, 0, { data })).toThrow(
				BadRequestException
			)
		}
	)

	it("requires exact part lengths and refuses conflicting duplicates without changing original bytes", async () => {
		const ticket = complete()
		expect(() => service.putPart(owner, ticket.uploadId, 0, { data: "AAAA" })).toThrow(
			BadRequestException
		)
		expect(() =>
			service.putPart(owner, ticket.uploadId, ticket.totalParts - 1, {
				data: Buffer.alloc(ticket.chunkBytes).toString("base64"),
			})
		).toThrow(BadRequestException)
		expect(() =>
			service.putPart(owner, ticket.uploadId, 0, {
				data: Buffer.alloc(ticket.chunkBytes).toString("base64"),
			})
		).toThrow(ConflictException)
		analyze.mockImplementation((file: Express.Multer.File) => {
			expect(file.buffer.equals(png)).toBe(true)
			return {}
		})
		await service.process(owner, ticket.uploadId, {})
	})

	it("checks whole-file SHA and existing file signatures before invoking the analyzer, then retires invalid uploads", async () => {
		const badHash = complete(png, owner, { sha256: "0".repeat(64) })
		await expect(service.process(owner, badHash.uploadId, {})).rejects.toBeInstanceOf(
			BadRequestException
		)
		expect(() => service.cancel(owner, badHash.uploadId)).toThrow(NotFoundException)
		const badFile = complete(Buffer.from("not-a-valid-image"))
		await expect(service.process(owner, badFile.uploadId, {})).rejects.toBeInstanceOf(
			BadRequestException
		)
		expect(analyze).not.toHaveBeenCalled()
	})

	it("bounds owners at two reservations and releases capacity on cancel", () => {
		const first = service.create(owner, metadata())
		service.create(owner, metadata())
		expect(() => service.create(owner, metadata())).toThrow(status(429))
		service.cancel(owner, first.uploadId)
		expect(service.create(owner, metadata())).toBeDefined()
	})

	it("bounds total reservations at32 independently of byte capacity", () => {
		const tickets = Array.from({ length: 32 }, (_, index) =>
			service.create({ ...owner, userId: `actor-${index}` }, { ...metadata(), size: 1 })
		)
		expect(() => service.create(owner, { ...metadata(), size: 1 })).toThrow(status(429))
		service.cancel({ ...owner, userId: "actor-0" }, tickets[0]!.uploadId)
		expect(service.create(owner, { ...metadata(), size: 1 })).toBeDefined()
	})

	it("reserves declared bytes upfront and never exceeds32MiB", () => {
		for (let index = 0; index < 6; index++)
			service.create(
				{ ...owner, userId: `actor-${index}` },
				{ ...metadata(), size: 5 * 1024 * 1024 }
			)
		expect(() => service.create(owner, { ...metadata(), size: 5 * 1024 * 1024 })).toThrow(
			status(429)
		)
		const last = service.create(owner, { ...metadata(), size: 2 * 1024 * 1024 })
		expect(() =>
			service.create({ ...owner, userId: "one-more" }, { ...metadata(), size: 1 })
		).toThrow(status(429))
		service.cancel(owner, last.uploadId)
		expect(service.create(owner, { ...metadata(), size: 1 })).toBeDefined()
	})

	it("expires unused tickets on access and background pruning frees capacity", () => {
		jest.useFakeTimers()
		service.onModuleInit()
		const first = complete()
		service.create(owner, metadata())
		jest.advanceTimersByTime(OCR_UPLOAD_TTL_MS)
		expect(() => service.putPart(owner, first.uploadId, 0, { data: "AAAA" })).toThrow(
			NotFoundException
		)
		expect(service.create(owner, metadata())).toBeDefined()
		expect(service.create(owner, metadata())).toBeDefined()
	})

	it("zeroes unprocessed bytes on cancellation, expiry, and shutdown", () => {
		jest.useFakeTimers()
		service.onModuleInit()
		const cancelled = complete()
		const cancelledBytes = service["uploads"].get(cancelled.uploadId)!.buffer
		expect(cancelledBytes.equals(png)).toBe(true)
		service.cancel(owner, cancelled.uploadId)
		expect(cancelledBytes.every(byte => byte === 0)).toBe(true)
		const expired = complete()
		const expiredBytes = service["uploads"].get(expired.uploadId)!.buffer
		jest.advanceTimersByTime(OCR_UPLOAD_TTL_MS)
		expect(expiredBytes.every(byte => byte === 0)).toBe(true)
		const shutdown = complete()
		const shutdownBytes = service["uploads"].get(shutdown.uploadId)!.buffer
		service.onModuleDestroy()
		expect(shutdownBytes.every(byte => byte === 0)).toBe(true)
		expect(analyze).not.toHaveBeenCalled()
	})

	it.each(["delete", "disconnect", "expiry"])(
		"aborts processing on %s but preserves bytes/reservation until analyzer settles",
		async cause => {
			jest.useFakeTimers()
			service.onModuleInit()
			const ticket = complete()
			service.create(owner, metadata())
			let finish!: (value: unknown) => void
			let sharedBuffer!: Buffer
			let forwarded!: AbortSignal
			analyze.mockImplementation((file: Express.Multer.File, _type, signal: AbortSignal) => {
				sharedBuffer = file.buffer
				forwarded = signal
				return new Promise(resolve => {
					finish = resolve
				})
			})
			const http = new AbortController()
			const pending = service.process(owner, ticket.uploadId, {}, http.signal)
			const rejected = expect(pending).rejects.toThrow(status(499))
			await expect(service.process(owner, ticket.uploadId, {})).rejects.toBeInstanceOf(
				ConflictException
			)
			expect(() => service.putPart(owner, ticket.uploadId, 0, { data: "AAAA" })).toThrow(
				ConflictException
			)
			if (cause === "delete") service.cancel(owner, ticket.uploadId)
			else if (cause === "disconnect") http.abort()
			else jest.advanceTimersByTime(OCR_UPLOAD_TTL_MS)
			expect(forwarded.aborted).toBe(true)
			expect(sharedBuffer.equals(png)).toBe(true)
			if (cause !== "expiry") expect(() => service.create(owner, metadata())).toThrow(status(429))
			else {
				// The unrelated expired ticket is gone; the active reservation remains.
				service.create(owner, metadata())
				expect(() => service.create(owner, metadata())).toThrow(status(429))
			}
			finish({ ignoredAbort: true })
			await rejected
			expect(sharedBuffer.every(byte => byte === 0)).toBe(true)
			expect(service.create(owner, metadata())).toBeDefined()
		}
	)

	it("clears bytes on analyzer failure and rejects an already-aborted process before OCR", async () => {
		const first = complete()
		let buffer!: Buffer
		analyze.mockImplementation((file: Express.Multer.File) => {
			buffer = file.buffer
			throw new HttpException("Safe OCR error", 422)
		})
		await expect(service.process(owner, first.uploadId, {})).rejects.toThrow(status(422))
		expect(buffer.every(byte => byte === 0)).toBe(true)
		const second = complete()
		const abort = new AbortController()
		abort.abort()
		await expect(service.process(owner, second.uploadId, {}, abort.signal)).rejects.toThrow(
			status(499)
		)
		expect(analyze).toHaveBeenCalledTimes(1)
	})
})
