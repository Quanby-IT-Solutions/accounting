import {
	BadGatewayException,
	BadRequestException,
	GatewayTimeoutException,
	HttpException,
	Logger,
	PayloadTooLargeException,
	ServiceUnavailableException,
	UnprocessableEntityException,
	UnsupportedMediaTypeException,
} from "@nestjs/common"
import { MODULE_METADATA } from "@nestjs/common/constants"
import type { ConfigService } from "@nestjs/config"

import { OcrUploadGateway } from "./ocr-upload.gateway"
import { OcrUploadService } from "./ocr-upload.service"
import { OcrModule } from "./ocr.module"
import { parsePaddleOcrResult } from "./paddleocr-extractor"
import { PaddleOcrService } from "./paddleocr.service"
import type { PaddleOcrResponse } from "./paddleocr.types"

jest.mock("@repo/contracts", () =>
	jest.requireActual("../../../../../packages/contracts/src/ocr-upload")
)
jest.mock("./paddleocr-extractor", () => ({ parsePaddleOcrResult: jest.fn() }))
jest.mock("@thallesp/nestjs-better-auth", () => ({ Session: () => () => undefined }))
jest.mock("@/common/realtime/socket-workspace-auth", () => ({
	authenticateSocketWorkspace: jest.fn(),
	socketAllowedOrigins: [],
}))

function pngFile(overrides: Partial<Express.Multer.File> = {}): Express.Multer.File {
	const buffer = Buffer.concat([
		Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
		Buffer.from("synthetic image bytes"),
	])
	return {
		originalname: "supplier-name.png",
		mimetype: "image/png",
		buffer,
		size: buffer.length,
		...overrides,
	} as Express.Multer.File
}

function workerResult(): PaddleOcrResponse {
	return {
		schemaVersion: 1,
		engine: "paddleocr",
		width: 1000,
		height: 1400,
		lines: [
			{
				text: "Invoice No: SI-1001",
				confidence: 0.96,
				box: [
					[100, 100],
					[500, 100],
					[500, 150],
					[100, 150],
				],
			},
		],
		warnings: [],
	}
}

function service(configuration: Record<string, string | number | undefined> = {}) {
	return new PaddleOcrService({ get: (key: string) => configuration[key] } as ConfigService)
}

describe("PaddleOcrService", () => {
	let fetchMock: jest.SpyInstance
	const parser = jest.mocked(parsePaddleOcrResult)

	beforeEach(() => {
		fetchMock = jest.spyOn(globalThis, "fetch").mockResolvedValue(Response.json(workerResult()))
		jest.spyOn(Logger.prototype, "log").mockImplementation(() => undefined)
		jest.spyOn(Logger.prototype, "warn").mockImplementation(() => undefined)
		parser.mockReset().mockReturnValue({
			fields: { invoice_number: { value: "SI-1001", confidence: 96, source: "text" } },
			tables: [],
			extractedText: "Invoice No: SI-1001",
			overallConfidence: 96,
			warnings: [],
		})
	})

	afterEach(() => {
		jest.restoreAllMocks()
		jest.useRealTimers()
	})

	it("correlates success and worker failures without logging document contents or credentials", async () => {
		const id = "a98c7200-1111-4222-8333-a123456789ab"
		await service({ PADDLEOCR_TOKEN: "synthetic-token-32-characters-long" }).analyze(
			pngFile(),
			"invoices",
			undefined,
			id
		)
		expect(fetchMock.mock.calls[0][1].headers["x-ocr-request-id"]).toBe(id)
		const success = JSON.parse(jest.mocked(Logger.prototype.log).mock.calls.at(-1)![0] as string)
		expect(success).toMatchObject({
			requestId: id,
			outcome: "success",
			status: 200,
			workerStatus: 200,
			stage: "parse",
		})
		expect(success.durationMs).toBeGreaterThanOrEqual(0)
		fetchMock.mockResolvedValueOnce(new Response("private-worker-body", { status: 504 }))
		await expect(
			service().analyze(pngFile(), "invoices", undefined, "private-customer-header")
		).rejects.toBeInstanceOf(GatewayTimeoutException)
		const timeout = JSON.parse(jest.mocked(Logger.prototype.log).mock.calls.at(-1)![0] as string)
		expect(timeout).toMatchObject({
			outcome: "timeout",
			status: 504,
			workerStatus: 504,
			stage: "worker",
		})
		expect(timeout.requestId).toMatch(/^[a-f0-9-]{36}$/)
		const logs = JSON.stringify(jest.mocked(Logger.prototype.log).mock.calls)
		for (const secret of [
			"supplier-name",
			"SI-1001",
			"synthetic-token",
			"private-customer-header",
			"private-worker-body",
		])
			expect(logs).not.toContain(secret)
	})
	it("preserves the worker busy status so callers can back off rather than treating it as unavailable", async () => {
		fetchMock.mockResolvedValueOnce(new Response("private diagnostic", { status: 429 }))
		const failure = await service()
			.analyze(pngFile(), "invoices")
			.catch(error => error)
		expect(failure.getStatus()).toBe(429)
		expect(
			JSON.parse(jest.mocked(Logger.prototype.log).mock.calls.at(-1)![0] as string)
		).toMatchObject({ outcome: "busy", status: 429 })
	})

	it("registers only local OCR and memory-upload providers without cloud-storage module imports", () => {
		expect(Reflect.getMetadata(MODULE_METADATA.IMPORTS, OcrModule) ?? []).toEqual([])
		expect(Reflect.getMetadata(MODULE_METADATA.PROVIDERS, OcrModule)).toEqual([
			PaddleOcrService,
			OcrUploadService,
			OcrUploadGateway,
		])
	})

	it("sends the uploaded bytes only to the local worker and retains the existing review contract", async () => {
		const file = pngFile()
		const result = await service().analyze(file, "purchase-invoices")
		expect(fetchMock).toHaveBeenCalledTimes(1)
		const [url, options] = fetchMock.mock.calls[0] as [string, RequestInit]
		expect(url).toBe("http://127.0.0.1:8001/recognize")
		expect(options.redirect).toBe("error")
		expect(options.headers).not.toHaveProperty("Authorization")
		const scan = (options.body as FormData).get("file") as File
		expect(scan.name).toBe("scan.png")
		expect(scan.type).toBe("image/png")
		expect(Buffer.from(await scan.arrayBuffer())).toEqual(file.buffer)
		expect(parser).toHaveBeenCalledWith(workerResult(), "purchase-invoices")
		expect(result).toMatchObject({
			documentType: "purchase-invoices",
			sourceFile: {
				name: file.originalname,
				contentType: file.mimetype,
				size: file.buffer.length,
				key: "",
			},
			fields: { invoice_number: { value: "SI-1001", confidence: 96, source: "text" } },
		})
		expect(result).not.toHaveProperty("hasHandwriting")
	})

	it("processes PDF bytes directly without requiring an object-storage adapter", async () => {
		const buffer = Buffer.from("%PDF-1.7\n1 0 obj << /Type /Page >> endobj\n%%EOF")
		await service().analyze(
			pngFile({ mimetype: "application/pdf", buffer, size: buffer.length }),
			"invoices"
		)
		const scan = (fetchMock.mock.calls[0][1].body as FormData).get("file") as File
		expect(scan.name).toBe("scan.pdf")
		expect(scan.type).toBe("application/pdf")
		expect(Buffer.from(await scan.arrayBuffer())).toEqual(buffer)
	})
	it.each(["pdf-text", "paddleocr"] as const)(
		"retains the validated %s extraction method without changing legacy worker support",
		async extractionMethod => {
			fetchMock.mockResolvedValueOnce(
				new Response(JSON.stringify({ ...workerResult(), extractionMethod }), {
					headers: { "content-type": "application/json" },
				})
			)
			await expect(service().analyze(pngFile(), "invoices")).resolves.toMatchObject({
				extractionMethod,
			})
		}
	)
	it("rejects an unsupported extraction method from the worker", async () => {
		fetchMock.mockResolvedValueOnce(
			new Response(JSON.stringify({ ...workerResult(), extractionMethod: "unknown-engine" }), {
				headers: { "content-type": "application/json" },
			})
		)
		await expect(service().analyze(pngFile(), "invoices")).rejects.toThrow(
			"invalid recognition data"
		)
	})

	it("accepts a single-page TIFF and rejects an additional image directory before inference", async () => {
		const buffer = Buffer.alloc(14)
		buffer.write("II", 0, "ascii")
		buffer.writeUInt16LE(42, 2)
		buffer.writeUInt32LE(8, 4)
		await service().analyze(
			pngFile({ mimetype: "image/tiff", buffer, size: buffer.length }),
			"invoices"
		)
		expect(fetchMock).toHaveBeenCalledTimes(1)
		const scan = (fetchMock.mock.calls[0][1].body as FormData).get("file") as File
		expect(scan.name).toBe("scan.tiff")
		fetchMock.mockClear()
		buffer.writeUInt32LE(14, 10)
		await expect(
			service().analyze(
				pngFile({ mimetype: "image/tiff", buffer, size: buffer.length }),
				"invoices"
			)
		).rejects.toThrow("one page at a time")
		expect(fetchMock).not.toHaveBeenCalled()
	})

	it("uses a shared internal token and blocks redirects from forwarding it", async () => {
		await service({
			PADDLEOCR_URL: "http://ocr-worker:8001/",
			PADDLEOCR_TOKEN: "synthetic-token-32-characters-long",
		}).analyze(pngFile(), "invoices")
		expect(fetchMock).toHaveBeenCalledWith(
			"http://ocr-worker:8001/recognize",
			expect.objectContaining({
				headers: expect.objectContaining({
					Accept: "application/json",
					Authorization: "Bearer synthetic-token-32-characters-long",
				}),
				redirect: "error",
			})
		)
	})

	it.each([
		{ NODE_ENV: "production" },
		{ PADDLEOCR_TOKEN: "short" },
		{ PADDLEOCR_URL: "file:///tmp/worker" },
		{ PADDLEOCR_URL: "http://user:password@ocr-worker" },
		{ PADDLEOCR_URL: "http://ocr-worker?token=secret" },
		{ PADDLEOCR_TIMEOUT_MS: 100_001 },
		{ PADDLEOCR_TIMEOUT_MS: "not a number" },
	])(
		"rejects invalid private-worker configuration before transmitting a scan: %j",
		async configuration => {
			await expect(service(configuration).analyze(pngFile(), "invoices")).rejects.toBeInstanceOf(
				ServiceUnavailableException
			)
			expect(fetchMock).not.toHaveBeenCalled()
		}
	)

	it.each([
		["empty", { buffer: Buffer.alloc(0), size: 0 }, BadRequestException],
		[
			"oversized",
			{ buffer: Buffer.alloc(5 * 1024 * 1024 + 1), size: 5 * 1024 * 1024 + 1 },
			PayloadTooLargeException,
		],
		["unsupported", { mimetype: "text/plain" }, BadRequestException],
		["disguised", { buffer: Buffer.from("not an image") }, BadRequestException],
		[
			"multipage PDF",
			{ mimetype: "application/pdf", buffer: Buffer.from("%PDF-1.7\n/Type /Page /Type /Page") },
			BadRequestException,
		],
		[
			"encrypted PDF",
			{ mimetype: "application/pdf", buffer: Buffer.from("%PDF-1.7\n/Encrypt 1 0 R") },
			BadRequestException,
		],
	])("rejects %s files before contacting the worker", async (_label, overrides, ErrorType) => {
		await expect(service().analyze(pngFile(overrides), "invoices")).rejects.toBeInstanceOf(
			ErrorType
		)
		expect(fetchMock).not.toHaveBeenCalled()
	})

	it("rejects unsupported document types before contacting the worker", async () => {
		await expect(service().analyze(pngFile(), "invalid" as "invoices")).rejects.toBeInstanceOf(
			BadRequestException
		)
		expect(fetchMock).not.toHaveBeenCalled()
	})

	it.each([
		[400, BadRequestException],
		[413, PayloadTooLargeException],
		[415, UnsupportedMediaTypeException],
		[422, UnprocessableEntityException],
		[401, ServiceUnavailableException],
		[403, ServiceUnavailableException],
		[408, GatewayTimeoutException],
		[429, HttpException],
		[503, ServiceUnavailableException],
		[504, GatewayTimeoutException],
		[500, BadGatewayException],
	])("maps worker HTTP %s to a sanitized application error", async (status, ErrorType) => {
		fetchMock.mockResolvedValue(
			new Response("private invoice data and worker traceback", { status })
		)
		const error = await service()
			.analyze(pngFile(), "invoices")
			.catch((reason: unknown) => reason)
		expect(error).toBeInstanceOf(ErrorType)
		expect((error as Error).message).not.toContain("private invoice")
		expect(parser).not.toHaveBeenCalled()
	})

	it("preserves processing-size failures for a small upload whose decoded image is too large", async () => {
		fetchMock.mockResolvedValue(
			Response.json({ detail: "private invoice dimensions" }, { status: 413 })
		)
		const error = await service()
			.analyze(pngFile(), "invoices")
			.catch(reason => reason)
		expect(error).toBeInstanceOf(PayloadTooLargeException)
		expect(error.getStatus()).toBe(413)
		expect(error.getResponse()).toEqual({
			statusCode: 413,
			code: "OCR_PROCESSING_SIZE_EXCEEDED",
			message: expect.stringContaining("fewer pixels"),
		})
		expect(JSON.stringify(error.getResponse())).not.toContain("private invoice")
		expect(parser).not.toHaveBeenCalled()
	})

	it.each([
		{ detail: "No readable text was found. Upload a clearer image." },
		{ code: "no_readable_text", detail: "private OCR text and native diagnostics" },
	])("returns a safe readable-text error for worker failure %j", async payload => {
		fetchMock.mockResolvedValue(Response.json(payload, { status: 422 }))
		const error = await service()
			.analyze(pngFile(), "invoices")
			.catch(reason => reason)
		expect(error).toBeInstanceOf(UnprocessableEntityException)
		expect(error.getResponse()).toEqual({
			statusCode: 422,
			code: "OCR_NO_READABLE_TEXT",
			message: expect.stringContaining("No readable text was found"),
		})
		expect(JSON.stringify(error.getResponse())).not.toContain("private OCR")
		expect(parser).not.toHaveBeenCalled()
	})

	it.each([
		{ detail: "Upload a single-page PDF or an image of one invoice." },
		{ detail: "Upload a single-page image of one invoice." },
		{ code: "single_page_required", detail: "private document name" },
	])("explains single-page failures without exposing worker details: %j", async payload => {
		fetchMock.mockResolvedValue(Response.json(payload, { status: 422 }))
		const error = await service()
			.analyze(pngFile(), "invoices")
			.catch(reason => reason)
		expect(error.getStatus()).toBe(422)
		expect(error.getResponse()).toEqual({
			statusCode: 422,
			code: "OCR_SINGLE_PAGE_REQUIRED",
			message: expect.stringContaining("one page at a time"),
		})
		expect(JSON.stringify(error.getResponse())).not.toContain("private document")
	})

	it.each([
		"{broken json",
		JSON.stringify({
			code: "unknown-private-code",
			detail: "private invoice number and traceback",
		}),
		JSON.stringify({ detail: [{ msg: "private form validation details" }] }),
		JSON.stringify({
			detail: "No readable text was found. Upload a clearer image. private suffix",
		}),
	])("keeps unknown invalid-document errors sanitized", async payload => {
		fetchMock.mockResolvedValue(new Response(payload, { status: 422 }))
		const error = await service()
			.analyze(pngFile(), "invoices")
			.catch(reason => reason)
		expect(error.getStatus()).toBe(422)
		expect(error.getResponse()).toEqual({
			statusCode: 422,
			code: "OCR_INVALID_DOCUMENT",
			message: expect.stringContaining("valid JPEG, PNG, TIFF or unencrypted single-page PDF"),
		})
		expect(JSON.stringify(error.getResponse())).not.toContain("private")
		expect(parser).not.toHaveBeenCalled()
	})

	it("bounds error bodies and does not trust an oversized failure's code", async () => {
		const cancel = jest.fn()
		fetchMock.mockResolvedValue(
			new Response(
				new ReadableStream({
					start(controller) {
						controller.enqueue(
							new TextEncoder().encode(
								JSON.stringify({ code: "no_readable_text", detail: "private".repeat(1000) })
							)
						)
					},
					cancel,
				}),
				{ status: 422 }
			)
		)
		const error = await service()
			.analyze(pngFile(), "invoices")
			.catch(reason => reason)
		expect(error.getResponse()).toMatchObject({ statusCode: 422, code: "OCR_INVALID_DOCUMENT" })
		expect(cancel).toHaveBeenCalledTimes(1)
		expect(JSON.stringify(error.getResponse())).not.toContain("private")
	})

	it("aborts a slow worker within the configured deadline", async () => {
		jest.useFakeTimers()
		fetchMock.mockImplementation(
			(_url: string, options: RequestInit) =>
				new Promise((_resolve, reject) => {
					options.signal!.addEventListener("abort", () =>
						reject(Object.assign(new Error("private detail"), { name: "AbortError" }))
					)
				})
		)
		const pending = service({ PADDLEOCR_TIMEOUT_MS: 1000 }).analyze(pngFile(), "invoices")
		const assertion = expect(pending).rejects.toBeInstanceOf(GatewayTimeoutException)
		await jest.advanceTimersByTimeAsync(1000)
		await assertion
		expect(jest.getTimerCount()).toBe(0)
	})
	it("provides an actionable image-engine failure without exposing worker diagnostics", async () => {
		fetchMock.mockResolvedValue(
			new Response(
				JSON.stringify({ code: "image_ocr_unavailable", detail: "private native path" }),
				{ status: 503 }
			)
		)
		await expect(service().analyze(pngFile(), "invoices")).rejects.toThrow(
			"Image OCR is unavailable on this computer. Upload the original PDF"
		)
	})
	it("cancels an abandoned scan without reporting it as a timeout", async () => {
		const controller = new AbortController()
		fetchMock.mockImplementation(
			(_url: string, options: RequestInit) =>
				new Promise((_resolve, reject) =>
					options.signal!.addEventListener("abort", () =>
						reject(new DOMException("Aborted", "AbortError"))
					)
				)
		)
		const pending = service().analyze(pngFile(), "invoices", controller.signal)
		controller.abort()
		await expect(pending).rejects.toMatchObject({
			status: 499,
			message: "OCR request was cancelled.",
		})
		expect(parser).not.toHaveBeenCalled()
	})
	it("does not send an already cancelled scan to the worker", async () => {
		const controller = new AbortController()
		controller.abort()
		await expect(service().analyze(pngFile(), "invoices", controller.signal)).rejects.toMatchObject(
			{ status: 499 }
		)
		expect(fetchMock).not.toHaveBeenCalled()
	})

	it("does not expose connection errors or scan content", async () => {
		fetchMock.mockRejectedValue(new Error("private customer invoice 123 and host details"))
		await expect(service().analyze(pngFile(), "invoices")).rejects.toThrow(
			"The local OCR worker is unavailable"
		)
		expect(Logger.prototype.warn).toHaveBeenCalledWith("The local OCR worker request failed.")
	})

	it.each([
		{ ...workerResult(), engine: "unknown" },
		{ ...workerResult(), schemaVersion: 2 },
		{ ...workerResult(), width: 0 },
		{ ...workerResult(), height: 50_001 },
		{ ...workerResult(), lines: [{ ...workerResult().lines[0], confidence: 101 }] },
		{ ...workerResult(), lines: [{ ...workerResult().lines[0], text: "a".repeat(4097) }] },
		{
			...workerResult(),
			lines: [
				{
					...workerResult().lines[0],
					box: [
						[-1, 0],
						[1, 0],
						[1, 1],
						[0, 1],
					],
				},
			],
		},
		{
			...workerResult(),
			lines: [
				{
					...workerResult().lines[0],
					box: [
						[0, 0],
						[1001, 0],
						[1, 1],
						[0, 1],
					],
				},
			],
		},
		{ ...workerResult(), lines: Array.from({ length: 5001 }, () => workerResult().lines[0]) },
		{ ...workerResult(), warnings: ["a".repeat(1001)] },
	])("rejects malformed or unbounded recognition payloads", async raw => {
		fetchMock.mockResolvedValue(Response.json(raw))
		await expect(service().analyze(pngFile(), "invoices")).rejects.toBeInstanceOf(
			BadGatewayException
		)
		expect(parser).not.toHaveBeenCalled()
	})

	it("enforces response size even if Content-Length is omitted", async () => {
		fetchMock.mockResolvedValue(
			new Response("a".repeat(8 * 1024 * 1024 + 1), {
				headers: { "content-type": "application/json" },
			})
		)
		await expect(service().analyze(pngFile(), "invoices")).rejects.toThrow("too much data")
		expect(parser).not.toHaveBeenCalled()
	})

	it.each([
		new Response("{broken", { headers: { "content-type": "application/json" } }),
		new Response("<html>worker unavailable</html>", { headers: { "content-type": "text/html" } }),
		new Response(null, { headers: { "content-type": "application/json" } }),
	])("rejects unreadable worker responses before extraction", async response => {
		fetchMock.mockResolvedValue(response)
		await expect(service().analyze(pngFile(), "invoices")).rejects.toBeInstanceOf(
			BadGatewayException
		)
		expect(parser).not.toHaveBeenCalled()
	})

	it("returns a clear result for scans without any readable text", async () => {
		parser.mockReturnValue({
			fields: {},
			tables: [],
			extractedText: "",
			overallConfidence: 0,
			warnings: [],
		})
		const error = await service()
			.analyze(pngFile(), "invoices")
			.catch(reason => reason)
		expect(error.getStatus()).toBe(422)
		expect(error.getResponse()).toMatchObject({
			code: "OCR_NO_READABLE_TEXT",
			message: expect.stringContaining("No readable text was found"),
		})
	})
})
