import { BadRequestException, UnauthorizedException, type ExecutionContext } from "@nestjs/common"
import { INTERCEPTORS_METADATA, PATH_METADATA, VERSION_METADATA } from "@nestjs/common/constants"
import { EventEmitter } from "node:events"
import { Readable } from "node:stream"
import type { UserSession } from "@thallesp/nestjs-better-auth"
import type { Request, Response } from "express"
import { of } from "rxjs"

import { requireCompanyActor } from "@/common/security/actor-policy"

import type { OcrUploadService } from "./ocr-upload.service"
import { OcrController } from "./ocr.controller"
import type { PaddleOcrService } from "./paddleocr.service"

jest.mock("@thallesp/nestjs-better-auth", () => ({ Session: () => () => undefined }))
jest.mock("@/common/security/actor-policy", () => ({ requireCompanyActor: jest.fn() }))
jest.mock("@repo/contracts", () =>
	jest.requireActual("../../../../../packages/contracts/src/ocr-upload")
)

describe("OcrController", () => {
	const analyze = jest.fn()
	const uploads = { create: jest.fn(), putPart: jest.fn(), process: jest.fn(), cancel: jest.fn() }
	const controller = new OcrController(
		{ analyze } as unknown as PaddleOcrService,
		uploads as unknown as OcrUploadService
	)
	const file = { originalname: "invoice.png" } as Express.Multer.File
	const session = { user: { id: "test-user" } } as UserSession

	beforeEach(() => {
		jest.resetAllMocks()
		jest
			.mocked(requireCompanyActor)
			.mockResolvedValue({ id: "test-user", companyId: "verified-company" } as Awaited<
				ReturnType<typeof requireCompanyActor>
			>)
	})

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
	it("forwards a safe correlation ID and exposes it on the response", async () => {
		const id = "a98c7200-1111-4222-8333-a123456789ab"
		const request = Object.assign(new EventEmitter(), {
			headers: { "x-ocr-request-id": id },
		}) as unknown as Request
		const response = Object.assign(new EventEmitter(), {
			writableEnded: false,
			setHeader: jest.fn(),
		}) as unknown as Response
		analyze.mockResolvedValue({ documentType: "invoices" })
		await controller.analyzeSourceDocument(file, "invoices", session, request, response)
		expect(response.setHeader).toHaveBeenCalledWith("X-OCR-Request-Id", id)
		expect(analyze).toHaveBeenCalledWith(file, "invoices", expect.any(AbortSignal), id)
	})

	it("cancels the worker request when the browser closes and removes listeners afterwards", async () => {
		const request = new EventEmitter() as Request
		const response = Object.assign(new EventEmitter(), {
			writableEnded: false,
			setHeader: jest.fn(),
		}) as unknown as Response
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

	it("binds every chunk action to the session and freshly verified company, never body owner fields", async () => {
		const bound = { ...session, session: { id: "verified-session" } } as UserSession
		const body = { filename: "scan.png", userId: "spoof", companyId: "spoof", sessionId: "spoof" }
		const owner = {
			userId: "test-user",
			sessionId: "verified-session",
			companyId: "verified-company",
		}
		await controller.createUpload(body, bound)
		await controller.uploadPart("ticket", 0, { data: "AAAA" }, bound)
		await controller.processUpload("ticket", {}, bound)
		await controller.cancelUpload("ticket", bound)
		expect(requireCompanyActor).toHaveBeenCalledTimes(4)
		expect(uploads.create).toHaveBeenCalledWith(owner, body)
		expect(uploads.putPart).toHaveBeenCalledWith(owner, "ticket", 0, { data: "AAAA" })
		expect(uploads.process).toHaveBeenCalledWith(owner, "ticket", {}, undefined, undefined)
		expect(uploads.cancel).toHaveBeenCalledWith(owner, "ticket")
	})

	it.each([null, { user: { id: "test-user" } }, { user: {}, session: { id: "session" } }])(
		"rejects missing account/session before any upload action: %j",
		async missing => {
			const missingSession = missing as unknown as UserSession
			for (const action of [
				() => controller.createUpload({}, missingSession),
				() => controller.uploadPart("ticket", 0, {}, missingSession),
				() => controller.processUpload("ticket", {}, missingSession),
				() => controller.cancelUpload("ticket", missingSession),
			])
				await expect(action()).rejects.toBeInstanceOf(UnauthorizedException)
			expect(requireCompanyActor).not.toHaveBeenCalled()
			for (const method of Object.values(uploads)) expect(method).not.toHaveBeenCalled()
		}
	)

	it("does not accept upload work after fresh company access is revoked", async () => {
		const bound = { ...session, session: { id: "verified-session" } } as UserSession
		const error = new UnauthorizedException("Unavailable")
		jest.mocked(requireCompanyActor).mockRejectedValue(error)
		for (const action of [
			() => controller.createUpload({}, bound),
			() => controller.uploadPart("ticket", 0, {}, bound),
			() => controller.processUpload("ticket", {}, bound),
			() => controller.cancelUpload("ticket", bound),
		])
			await expect(action()).rejects.toBe(error)
		for (const method of Object.values(uploads)) expect(method).not.toHaveBeenCalled()
	})

	it("forwards process correlation and cancels assembled OCR on HTTP disconnect", async () => {
		const bound = { ...session, session: { id: "verified-session" } } as UserSession
		const requestId = "a98c7200-1111-4222-8333-a123456789ab"
		const request = Object.assign(new EventEmitter(), {
			headers: { "x-ocr-request-id": requestId },
		}) as unknown as Request
		const response = Object.assign(new EventEmitter(), {
			writableEnded: false,
			setHeader: jest.fn(),
		}) as unknown as Response
		let forwarded: AbortSignal | undefined
		uploads.process.mockImplementation((_owner, _id, _body, signal: AbortSignal) => {
			forwarded = signal
			return new Promise(resolve =>
				signal.addEventListener("abort", () => resolve({ cancelled: true }))
			)
		})
		const pending = controller.processUpload("ticket", {}, bound, request, response)
		await Promise.resolve()
		await Promise.resolve()
		response.emit("close")
		await expect(pending).resolves.toEqual({ cancelled: true })
		expect(forwarded?.aborted).toBe(true)
		expect(uploads.process).toHaveBeenCalledWith(
			{ userId: "test-user", sessionId: "verified-session", companyId: "verified-company" },
			"ticket",
			{},
			expect.any(AbortSignal),
			requestId
		)
		expect(response.setHeader).toHaveBeenCalledWith("X-OCR-Request-Id", requestId)
		expect(request.listenerCount("aborted")).toBe(0)
		expect(response.listenerCount("close")).toBe(0)
	})

	it.each([undefined, "private-invalid-header"])(
		"uses the owned upload ID when process has no valid request header: %s",
		async incoming => {
			const uploadId = "8a058684-26f7-4dd6-91de-5537456049ac"
			const bound = { ...session, session: { id: "verified-session" } } as UserSession
			const request = Object.assign(new EventEmitter(), {
				headers: { "x-ocr-request-id": incoming },
			}) as unknown as Request
			const response = Object.assign(new EventEmitter(), {
				writableEnded: false,
				setHeader: jest.fn(),
			}) as unknown as Response
			uploads.process.mockResolvedValue({ ok: true })
			await controller.processUpload(uploadId, {}, bound, request, response)
			expect(response.setHeader).toHaveBeenCalledWith("X-OCR-Request-Id", uploadId)
			expect(uploads.process.mock.calls[0]?.[4]).toBe(uploadId)
		}
	)

	it("preserves a disconnect that happened while fresh company access was being resolved", async () => {
		const bound = { ...session, session: { id: "verified-session" } } as UserSession
		let resolveActor!: (actor: Awaited<ReturnType<typeof requireCompanyActor>>) => void
		jest.mocked(requireCompanyActor).mockImplementation(
			() =>
				new Promise(resolve => {
					resolveActor = resolve
				})
		)
		const request = Object.assign(new EventEmitter(), { headers: {} }) as unknown as Request
		const responseState = Object.assign(new EventEmitter(), {
			writableEnded: false,
			destroyed: false,
			setHeader: jest.fn(),
		})
		uploads.process.mockImplementation((_owner, _id, _body, signal: AbortSignal) => {
			expect(signal.aborted).toBe(true)
			return Promise.resolve({ cancelled: true })
		})
		const pending = controller.processUpload(
			"8a058684-26f7-4dd6-91de-5537456049ac",
			{},
			bound,
			request,
			responseState as unknown as Response
		)
		responseState.destroyed = true
		responseState.emit("close")
		resolveActor({ id: "test-user", companyId: "verified-company" } as Awaited<
			ReturnType<typeof requireCompanyActor>
		>)
		await expect(pending).resolves.toEqual({ cancelled: true })
	})
})
