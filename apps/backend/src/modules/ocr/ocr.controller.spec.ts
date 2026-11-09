import { BadRequestException, UnauthorizedException, type ExecutionContext } from "@nestjs/common"
import { INTERCEPTORS_METADATA, PATH_METADATA, VERSION_METADATA } from "@nestjs/common/constants"
import { EventEmitter } from "node:events"
import { Readable } from "node:stream"
import type { UserSession } from "@thallesp/nestjs-better-auth"
import type { Request, Response } from "express"
import { of } from "rxjs"

import { OcrController } from "./ocr.controller"
import type { PaddleOcrService } from "./paddleocr.service"

jest.mock("@thallesp/nestjs-better-auth", () => ({ Session: () => () => undefined }))

describe("OcrController", () => {
	const analyze = jest.fn()
	const controller = new OcrController({ analyze } as unknown as PaddleOcrService)
	const file = { originalname: "invoice.png" } as Express.Multer.File
	const session = { user: { id: "test-user" } } as UserSession

	beforeEach(() => analyze.mockReset())

	it("explicitly serves the versioned OCR route expected by the web proxy", () => {
		expect(Reflect.getMetadata(PATH_METADATA, OcrController)).toBe("ocr")
		expect(Reflect.getMetadata(VERSION_METADATA, OcrController)).toBe("1")
	})

	it("rejects unauthenticated scans before extraction", async () => {
		await expect(
			controller.analyzeSourceDocument(file, "invoices", null as unknown as UserSession)
		).rejects.toBeInstanceOf(UnauthorizedException)
		expect(analyze).not.toHaveBeenCalled()
	})

	it("rejects invalid source types and missing files before extraction", async () => {
		await expect(
			controller.analyzeSourceDocument(file, "unrecognized", session)
		).rejects.toBeInstanceOf(BadRequestException)
		await expect(
			controller.analyzeSourceDocument(
				undefined as unknown as Express.Multer.File,
				"invoices",
				session
			)
		).rejects.toBeInstanceOf(BadRequestException)
		expect(analyze).not.toHaveBeenCalled()
	})

	it("extracts a supported document only for an authenticated user", async () => {
		analyze.mockResolvedValue({ documentType: "purchase-invoices" })
		await expect(
			controller.analyzeSourceDocument(file, "purchase-invoices", session)
		).resolves.toEqual({ documentType: "purchase-invoices" })
		expect(analyze).toHaveBeenCalledWith(file, "purchase-invoices")
	})

	it("accepts an actual multipart upload containing exactly one image", async () => {
		const boundary = "ocr-unit-test-boundary"
		const body = Buffer.from(
			`--${boundary}\r\nContent-Disposition: form-data; name="file"; filename="invoice.png"\r\nContent-Type: image/png\r\n\r\nimage-content\r\n--${boundary}--\r\n`
		)
		const request = Object.assign(Readable.from([body]), {
			headers: {
				"content-type": `multipart/form-data; boundary=${boundary}`,
				"content-length": String(body.length),
			},
			method: "POST",
			file: undefined as Express.Multer.File | undefined,
		})
		const [Interceptor] = Reflect.getMetadata(
			INTERCEPTORS_METADATA,
			OcrController.prototype.analyzeSourceDocument
		)
		const interceptor = new Interceptor()
		const context = {
			switchToHttp: () => ({ getRequest: () => request, getResponse: () => ({}) }),
		} as unknown as ExecutionContext
		await expect(interceptor.intercept(context, { handle: () => of(null) })).resolves.toBeDefined()
		expect(request.file?.originalname).toBe("invoice.png")
		expect(request.file?.buffer.toString()).toBe("image-content")
	})
	it("cancels the worker request when the browser closes and removes listeners afterwards", async () => {
		const request = new EventEmitter() as Request
		const response = Object.assign(new EventEmitter(), { writableEnded: false }) as Response
		let forwarded: AbortSignal | undefined
		analyze.mockImplementation((_file, _type, signal: AbortSignal) => {
			forwarded = signal
			return new Promise(resolve =>
				signal.addEventListener("abort", () => resolve({ cancelled: true }))
			)
		})
		const pending = controller.analyzeSourceDocument(file, "invoices", session, request, response)
		response.emit("close")
		await expect(pending).resolves.toEqual({ cancelled: true })
		expect(forwarded!.aborted).toBe(true)
		expect(request.listenerCount("aborted")).toBe(0)
		expect(response.listenerCount("close")).toBe(0)
	})
})
