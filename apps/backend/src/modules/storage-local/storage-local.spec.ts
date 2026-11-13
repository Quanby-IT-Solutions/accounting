import { createHash } from "node:crypto"
import { EventEmitter } from "node:events"
import { mkdtemp, realpath, rm } from "node:fs/promises"
import type { Server } from "node:http"
import { tmpdir } from "node:os"
import path from "node:path"
import { Readable } from "node:stream"

import { HttpLocalMirrorProvider } from "./local-mirror-provider"
import { createLocalStorageServer } from "./server"

const token = "synthetic-local-storage-token-at-least-32-characters"
const bytes = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10])
const record = {
	key: "companies/company-a/profile/11111111-1111-4111-8111-111111111111.png",
	generation: "11111111-1111-4111-8111-111111111111",
	size: bytes.length,
	sha256: createHash("sha256").update(bytes).digest("hex"),
	contentType: "image/png",
}
function packet(input: object, content = Buffer.alloc(0)) {
	const header = Buffer.from(JSON.stringify(input))
	const prefix = Buffer.alloc(4)
	prefix.writeUInt32BE(header.length)
	return Buffer.concat([prefix, header, content])
}
class Reply extends EventEmitter {
	statusCode = 200
	headers: Record<string, unknown> = {}
	body: Buffer = Buffer.alloc(0)
	writableEnded = false
	writableFinished = false
	setHeader(name: string, value: unknown) {
		this.headers[name.toLowerCase()] = value
	}
	writeHead(status: number, headers?: Record<string, unknown>) {
		this.statusCode = status
		for (const [key, value] of Object.entries(headers ?? {})) this.setHeader(key, value)
		return this
	}
	end(body?: Buffer) {
		this.body = body ?? Buffer.alloc(0)
		this.writableEnded = true
		this.writableFinished = true
		this.emit("finish")
		return this
	}
}
function request(
	server: Server,
	url: string,
	body: Buffer,
	authorization: string | undefined = `Bearer ${token}`,
	method = "POST"
) {
	const input = Object.assign(Readable.from([body]), {
		url,
		method,
		headers: { authorization, "content-length": String(body.length) },
	})
	const reply = new Reply()
	const completion = new Promise<void>(resolve => {
		reply.once("finish", resolve)
		;(server.listeners("request")[0] as Function)(input, reply)
	})
	return { reply, completion }
}

describe("private local storage service", () => {
	let directory: string
	beforeEach(async () => {
		directory = await realpath(await mkdtemp(path.join(tmpdir(), "qcas-local-service-")))
	})
	afterEach(async () => {
		await rm(directory, { recursive: true, force: true })
	})
	function fixture(timeoutMs = 1000, maxConcurrent = 4) {
		const provider = {
			put: jest.fn(async () => {}),
			get: jest.fn(async () => bytes),
			delete: jest.fn(async () => {}),
		}
		const server = createLocalStorageServer({
			root: directory,
			token,
			provider,
			timeoutMs,
			maxConcurrent,
		})
		return { server, provider }
	}
	it("authenticates before parsing or touching storage and exposes no token in errors", async () => {
		const { server, provider } = fixture()
		for (const authorization of [undefined, "Bearer wrong"]) {
			const result = request(
				server,
				"/v1/put",
				Buffer.from("private malformed data"),
				authorization ?? ""
			)
			await result.completion
			expect(result.reply.statusCode).toBe(401)
			expect(result.reply.body.length).toBe(0)
		}
		expect(provider.put).not.toHaveBeenCalled()
	})
	it("validates framed bytes and streams private authorized content", async () => {
		const { server, provider } = fixture()
		let result = request(server, "/v1/put", packet(record, bytes))
		await result.completion
		expect(result.reply.statusCode).toBe(204)
		expect(provider.put).toHaveBeenCalledWith(record, bytes, expect.any(AbortSignal))
		result = request(server, "/v1/get", packet({ ...record, maxBytes: 8 }))
		await result.completion
		expect(result.reply.body).toEqual(bytes)
		expect(result.reply.headers["cache-control"]).toBe("private, no-store")
		result = request(server, "/v1/delete", packet(record))
		await result.completion
		expect(result.reply.statusCode).toBe(204)
		expect(provider.delete).toHaveBeenCalled()
	})
	it("rejects traversal, invalid hashes, invalid sizes, extra content and malformed framing", async () => {
		const { server, provider } = fixture()
		for (const [url, body] of [
			["/v1/put", packet({ ...record, key: "../outside" }, bytes)],
			["/v1/put", packet({ ...record, sha256: "0".repeat(64) }, bytes)],
			["/v1/get", packet({ ...record, maxBytes: 21 * 1024 * 1024 })],
			["/v1/delete", packet(record, bytes)],
			["/v1/put", Buffer.from("invalid")],
		] as const) {
			const result = request(server, url, body)
			await result.completion
			expect(result.reply.statusCode).toBe(400)
		}
		expect(provider.put).not.toHaveBeenCalled()
		expect(provider.get).not.toHaveBeenCalled()
		expect(provider.delete).not.toHaveBeenCalled()
	})
	it("returns missing objects as404 and accepts HEAD health probes", async () => {
		const { server, provider } = fixture()
		provider.get.mockRejectedValue(Object.assign(new Error("private path"), { name: "NotFound" }))
		let result = request(server, "/v1/get", packet({ ...record, maxBytes: 8 }))
		await result.completion
		expect(result.reply.statusCode).toBe(404)
		result = request(server, "/ready", Buffer.alloc(0), "", "HEAD")
		await result.completion
		expect(result.reply.statusCode).toBe(200)
	})
	it("bounds a stalled operation and refuses additional disk work at capacity", async () => {
		const { server, provider } = fixture(20, 1)
		provider.put.mockImplementation(() => new Promise<void>(() => {}))
		const first = request(server, "/v1/put", packet(record, bytes))
		await new Promise(resolve => setImmediate(resolve))
		const second = request(server, "/v1/put", packet(record, bytes))
		await second.completion
		expect(second.reply.statusCode).toBe(503)
		await new Promise(resolve => setTimeout(resolve, 40))
		expect(first.reply.statusCode).toBe(504)
		expect(provider.put).toHaveBeenCalledTimes(1)
	})
	it("keeps readable storage unhealthy until its migration readiness check succeeds", async () => {
		const readiness = jest.fn(async (): Promise<void> => {
			throw new Error("Private migration marker is absent")
		})
		const provider = {
			put: jest.fn(),
			get: jest.fn(),
			delete: jest.fn(),
		}
		const server = createLocalStorageServer({ root: directory, token, provider, readiness })
		let result = request(server, "/ready", Buffer.alloc(0), "", "HEAD")
		await result.completion
		expect(result.reply.statusCode).toBe(503)
		readiness.mockImplementation(async () => {})
		result = request(server, "/ready", Buffer.alloc(0), "", "HEAD")
		await result.completion
		expect(result.reply.statusCode).toBe(200)
	})
})

describe("local storage HTTP client", () => {
	afterEach(() => jest.restoreAllMocks())
	it("uses the private token, rejects redirects and forwards cancellation", async () => {
		const fetchMock = jest
			.spyOn(globalThis, "fetch")
			.mockResolvedValue(new Response(null, { status: 204 }))
		const client = new HttpLocalMirrorProvider("http://local-files:8002", token)
		const signal = AbortSignal.timeout(1000)
		await client.put(record, bytes, signal)
		expect(fetchMock).toHaveBeenCalledWith(
			"http://local-files:8002/v1/put",
			expect.objectContaining({
				redirect: "error",
				signal,
				headers: expect.objectContaining({ authorization: `Bearer ${token}` }),
			})
		)
		const sent = fetchMock.mock.calls[0]![1]!.body as Buffer
		const length = sent.readUInt32BE(0)
		expect(JSON.parse(sent.subarray(4, 4 + length).toString())).toEqual(record)
		expect(sent.subarray(4 + length)).toEqual(bytes)
	})
	it("bounds unknown-length streaming responses and maps missing objects", async () => {
		const fetchMock = jest.spyOn(globalThis, "fetch").mockResolvedValue(new Response(bytes))
		const client = new HttpLocalMirrorProvider("http://local-files:8002", token)
		await expect(client.get(record, 4, AbortSignal.timeout(1000))).rejects.toThrow("permitted size")
		fetchMock.mockResolvedValue(new Response(null, { status: 404 }))
		await expect(client.get(record, 8, AbortSignal.timeout(1000))).rejects.toMatchObject({
			name: "NotFound",
		})
	})
	it("rejects origins with credentials, paths, queries and unsupported protocols", () => {
		for (const url of [
			"file:///data",
			"http://user:pass@files",
			"http://files/path",
			"http://files/?token=x",
		])
			expect(() => new HttpLocalMirrorProvider(url, token)).toThrow()
		expect(() => new HttpLocalMirrorProvider("http://files", "short")).toThrow()
	})
})
