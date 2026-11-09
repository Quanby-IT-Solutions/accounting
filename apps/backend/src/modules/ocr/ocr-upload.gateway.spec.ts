import { HttpException } from "@nestjs/common"
import { createHash } from "node:crypto"
import type { Socket } from "socket.io"

import { OCR_UPLOAD_MAX_FILE_BYTES } from "@repo/contracts"

import { authenticateSocketWorkspace } from "@/common/realtime/socket-workspace-auth"

import { OcrUploadGateway } from "./ocr-upload.gateway"
import { OcrUploadService } from "./ocr-upload.service"
import type { PaddleOcrService } from "./paddleocr.service"

jest.mock("@repo/contracts", () =>
	jest.requireActual("../../../../../packages/contracts/src/ocr-upload")
)
jest.mock("@/common/realtime/socket-workspace-auth", () => ({
	authenticateSocketWorkspace: jest.fn(),
	socketAllowedOrigins: ["https://app.example.test"],
}))

const png = Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), Buffer.alloc(83401, 42)])
const metadata = {
	documentType: "invoices",
	filename: "private original.png",
	contentType: "image/png",
	size: png.length,
	sha256: createHash("sha256").update(png).digest("hex"),
}
const owner = { userId: "actor-a", sessionId: "session-a", companyId: "company-a" }
const identity = {
	actor: {
		id: owner.userId,
		companyId: owner.companyId,
		role: "accountant",
		isAdmin: false,
		workspaceRole: null,
	},
	sessionId: owner.sessionId,
} as Awaited<ReturnType<typeof authenticateSocketWorkspace>>
function client(id = "socket-a") {
	return {
		id,
		connected: true,
		handshake: {
			headers: { cookie: "session-cookie" },
			auth: { userId: "victim", companyId: "victim-company" },
		},
		emit: jest.fn(),
		disconnect: jest.fn(),
	} as unknown as Socket
}

describe("OcrUploadGateway authenticated binary transfer", () => {
	let uploads: OcrUploadService
	let gateway: OcrUploadGateway
	let analyze: jest.Mock
	beforeEach(() => {
		jest.resetAllMocks()
		jest.useFakeTimers()
		jest.mocked(authenticateSocketWorkspace).mockResolvedValue(identity)
		analyze = jest.fn().mockResolvedValue({ documentType: "invoices" })
		uploads = new OcrUploadService({ analyze } as unknown as PaddleOcrService)
		gateway = new OcrUploadGateway(uploads)
	})
	afterEach(() => {
		gateway.onApplicationShutdown()
		uploads.onModuleDestroy()
		jest.restoreAllMocks()
		jest.useRealTimers()
	})
	const frame = (id: string, index = 0) => ({
		uploadId: id,
		index,
		data: png.subarray(index * 3072, index * 3072 + 12288),
	})

	it("authenticates once, sends ready after binding, then feeds original bytes into the existing OCR service", async () => {
		const socket = client()
		const ticket = uploads.create(owner, metadata)
		await gateway.handleConnection(socket)
		expect(socket.emit).toHaveBeenCalledWith("ocr.ready", { ready: true })
		for (let index = 0; index < ticket.totalParts; index += 4)
			expect(gateway.handlePart(socket, frame(ticket.uploadId, index))).toEqual({ ok: true })
		expect(authenticateSocketWorkspace).toHaveBeenCalledTimes(1)
		analyze.mockImplementation((file: Express.Multer.File) => {
			expect(file.buffer.equals(png)).toBe(true)
			return { exact: true }
		})
		await expect(uploads.process(owner, ticket.uploadId, {})).resolves.toEqual({ exact: true })
		expect(analyze).toHaveBeenCalledTimes(1)
	})

	it("does not accept frames before authentication or from a rejected session", async () => {
		const socket = client()
		expect(gateway.handlePart(socket, {})).toMatchObject({ ok: false, status: 401 })
		jest
			.mocked(authenticateSocketWorkspace)
			.mockRejectedValue(new Error("private database details"))
		await gateway.handleConnection(socket)
		expect(socket.disconnect).toHaveBeenCalledWith(true)
		expect(socket.emit).not.toHaveBeenCalled()
		expect(gateway.handlePart(socket, {})).toMatchObject({ ok: false, status: 401 })
	})

	it("does not bind a socket that disconnects while authentication is pending", async () => {
		let authenticate!: (value: typeof identity) => void
		jest.mocked(authenticateSocketWorkspace).mockReturnValue(
			new Promise(resolve => {
				authenticate = resolve
			})
		)
		const socket = client()
		const pending = gateway.handleConnection(socket)
		Object.assign(socket, { connected: false })
		gateway.handleDisconnect(socket)
		authenticate(identity)
		await pending
		expect(socket.emit).not.toHaveBeenCalled()
		expect(jest.getTimerCount()).toBe(0)
	})

	it.each([
		{ ...owner, userId: "victim" },
		{ ...owner, sessionId: "other-session" },
		{ ...owner, companyId: "other-company" },
	])("never lets handshake identity claims write a foreign upload (%j)", async foreign => {
		const ticket = uploads.create(foreign, metadata)
		const socket = client()
		await gateway.handleConnection(socket)
		expect(gateway.handlePart(socket, frame(ticket.uploadId))).toMatchObject({
			ok: false,
			status: 404,
		})
	})

	it.each([
		null,
		{},
		{ uploadId: "not-a-uuid", index: 0, data: Buffer.alloc(12288) },
		{ uploadId: "22222222-2222-4222-8222-222222222222", index: "0", data: Buffer.alloc(12288) },
		{ uploadId: "22222222-2222-4222-8222-222222222222", index: 0, data: "base64-is-not-binary" },
		{
			uploadId: "22222222-2222-4222-8222-222222222222",
			index: 0,
			data: Buffer.alloc(12288),
			userId: "victim",
		},
	])("rejects malformed frame metadata without trusting caller fields (%j)", async body => {
		const socket = client()
		await gateway.handleConnection(socket)
		const put = jest.spyOn(uploads, "putBinaryParts")
		expect(gateway.handlePart(socket, body)).toMatchObject({ ok: false, status: 400 })
		expect(put).not.toHaveBeenCalled()
	})

	it("bounds decoded frame size before touching the shared store", async () => {
		const socket = client()
		await gateway.handleConnection(socket)
		const put = jest.spyOn(uploads, "putBinaryParts")
		expect(
			gateway.handlePart(socket, {
				...frame("22222222-2222-4222-8222-222222222222"),
				data: Buffer.alloc(12289),
			})
		).toMatchObject({ ok: false, status: 413 })
		expect(put).not.toHaveBeenCalled()
	})

	it("bounds repeated binary bytes and malformed frame work per connection", async () => {
		const socket = client()
		const ticket = uploads.create(owner, metadata)
		await gateway.handleConnection(socket)
		let response: { ok: boolean; status?: number } = { ok: true }
		for (let total = 0; total <= 2 * OCR_UPLOAD_MAX_FILE_BYTES; total += 12288)
			response = gateway.handlePart(socket, frame(ticket.uploadId))
		expect(response).toMatchObject({ ok: false, status: 429 })
		expect(socket.disconnect).toHaveBeenCalledWith(true)
		const malformed = client("socket-b")
		await gateway.handleConnection(malformed)
		for (let count = 0; count <= 4096; count++) response = gateway.handlePart(malformed, {})
		expect(response).toMatchObject({ ok: false, status: 429 })
		expect(malformed.disconnect).toHaveBeenCalledWith(true)
	})

	it("keeps partial bytes available for idempotent HTTP fallback after the socket closes", async () => {
		const socket = client()
		const ticket = uploads.create(owner, metadata)
		await gateway.handleConnection(socket)
		expect(gateway.handlePart(socket, frame(ticket.uploadId))).toEqual({ ok: true })
		gateway.handleDisconnect(socket)
		for (let index = 0; index < ticket.totalParts; index++)
			uploads.putPart(owner, ticket.uploadId, index, {
				data: png.subarray(index * 3072, (index + 1) * 3072).toString("base64"),
			})
		await uploads.process(owner, ticket.uploadId, {})
		expect(analyze).toHaveBeenCalledTimes(1)
		expect(gateway.handlePart(socket, frame(ticket.uploadId))).toMatchObject({
			ok: false,
			status: 401,
		})
	})

	it.each([
		{ ...identity, sessionId: "changed-session" },
		{ ...identity, actor: { ...identity.actor, companyId: "changed-company" } },
		{ ...identity, actor: { ...identity.actor, id: "changed-user" } },
		{ ...identity, actor: { ...identity.actor, role: "administrator" } },
		{ ...identity, actor: { ...identity.actor, isAdmin: true } },
		{ ...identity, actor: { ...identity.actor, workspaceRole: "viewer" } },
	])("revalidates session and authority while a socket is open (%j)", async changed => {
		const socket = client()
		await gateway.handleConnection(socket)
		jest.mocked(authenticateSocketWorkspace).mockResolvedValue(changed as typeof identity)
		await (gateway as any).validateClient(socket)
		expect(socket.disconnect).toHaveBeenCalledWith(true)
		expect(gateway.handlePart(socket, {})).toMatchObject({ ok: false, status: 401 })
	})

	it("periodically rejects revoked sessions without refreshing the browser's session", async () => {
		const socket = client()
		await gateway.handleConnection(socket)
		jest.mocked(authenticateSocketWorkspace).mockRejectedValue(new Error("Session revoked"))
		await jest.advanceTimersByTimeAsync(15000)
		expect(authenticateSocketWorkspace).toHaveBeenCalledTimes(2)
		expect(socket.disconnect).toHaveBeenCalledWith(true)
		expect(jest.getTimerCount()).toBe(0)
	})

	it("sanitizes unexpected store errors instead of exposing native document details", async () => {
		const socket = client()
		await gateway.handleConnection(socket)
		jest.spyOn(uploads, "putBinaryParts").mockImplementation(() => {
			throw new Error("private document text")
		})
		expect(gateway.handlePart(socket, frame("22222222-2222-4222-8222-222222222222"))).toEqual({
			ok: false,
			status: 503,
			message: "The scan could not be transferred. Try again.",
		})
		jest.spyOn(uploads, "putBinaryParts").mockImplementation(() => {
			throw new HttpException({ message: ["private text"] }, 400)
		})
		expect(gateway.handlePart(socket, frame("22222222-2222-4222-8222-222222222222"))).toEqual({
			ok: false,
			status: 400,
			message: "The scan could not be transferred. Try again.",
		})
	})

	it("cleans timers on shutdown and ignores a late successful authentication", async () => {
		const active = client()
		await gateway.handleConnection(active)
		let finish!: (value: typeof identity) => void
		jest.mocked(authenticateSocketWorkspace).mockReturnValue(
			new Promise(resolve => {
				finish = resolve
			})
		)
		const pending = client("pending")
		const connecting = gateway.handleConnection(pending)
		gateway.onApplicationShutdown()
		finish(identity)
		await connecting
		expect(active.disconnect).toHaveBeenCalledWith(true)
		expect(pending.disconnect).toHaveBeenCalledWith(true)
		expect(pending.emit).not.toHaveBeenCalled()
		expect(jest.getTimerCount()).toBe(0)
	})
})
