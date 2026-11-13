import { createHash, timingSafeEqual } from "node:crypto"
import { constants } from "node:fs"
import { access, lstat } from "node:fs/promises"
import { createServer, type IncomingMessage, type ServerResponse } from "node:http"
import path from "node:path"

import {
	assertMirrorObject,
	assertMirrorReference,
	type MirrorBlobProvider,
	type MirrorObject,
} from "../s3/mirror-provider"
import { createConfiguredLocalProvider } from "./local-provider-config"

const MAX_HEADER = 65_536
const MAX_BYTES = 20 * 1024 * 1024
const MAX_REQUEST = MAX_HEADER + MAX_BYTES + 4

async function readPacket(request: IncomingMessage) {
	let total = 0
	const chunks: Buffer[] = []
	for await (const chunk of request) {
		total += chunk.length
		if (total > MAX_REQUEST) throw Object.assign(new Error("Too large"), { status: 413 })
		chunks.push(Buffer.from(chunk))
	}
	const packet = Buffer.concat(chunks)
	if (packet.length < 4) throw new Error("Incomplete request")
	const length = packet.readUInt32BE(0)
	if (!length || length > MAX_HEADER || length + 4 > packet.length)
		throw new Error("Invalid header")
	const record = JSON.parse(packet.subarray(4, 4 + length).toString("utf8"))
	if (!record || typeof record !== "object" || Array.isArray(record))
		throw new Error("Invalid record")
	return { record, bytes: packet.subarray(4 + length) }
}

export function createLocalStorageServer(options: {
	token: string
	provider: MirrorBlobProvider
	root: string
	maxConcurrent?: number
	timeoutMs?: number
	readiness?: () => Promise<void>
}) {
	if (options.token.length < 32)
		throw new Error("LOCAL_STORAGE_TOKEN must contain at least 32 characters")
	const root = path.resolve(options.root)
	if (root === path.parse(root).root) throw new Error("Invalid local storage directory")
	const maximum = options.maxConcurrent ?? 4
	const timeout = options.timeoutMs ?? 10_000
	if (
		!Number.isInteger(maximum) ||
		maximum < 1 ||
		maximum > 32 ||
		!Number.isInteger(timeout) ||
		timeout < 1 ||
		timeout > 60_000
	)
		throw new Error("Invalid local storage limits")
	const expected = createHash("sha256").update(`Bearer ${options.token}`).digest()
	let active = 0
	let probe: Promise<void> | undefined
	const handleRequest = async (request: IncomingMessage, response: ServerResponse) => {
		response.setHeader("Cache-Control", "private, no-store")
		response.setHeader("X-Content-Type-Options", "nosniff")
		const send = (status: number) => {
			if (!response.writableEnded) response.writeHead(status).end()
		}
		if (["GET", "HEAD"].includes(request.method ?? "") && request.url === "/ready") {
			let deadline: ReturnType<typeof setTimeout> | undefined
			try {
				// Keep one outstanding filesystem probe when a damaged disk stalls.
				probe ??= (async () => {
					const stat = await lstat(root)
					if (!stat.isDirectory() || stat.isSymbolicLink()) throw new Error("Invalid root")
					await access(root, constants.R_OK | constants.W_OK | constants.X_OK)
					await options.readiness?.()
				})().finally(() => {
					probe = undefined
				})
				await Promise.race([
					probe,
					new Promise<never>((_resolve, reject) => {
						deadline = setTimeout(() => reject(new Error("Probe timed out")), 2_000)
						deadline.unref()
					}),
				])
				send(200)
			} catch {
				send(503)
			} finally {
				if (deadline) clearTimeout(deadline)
			}
			return
		}
		const authorization = request.headers.authorization
		if (
			typeof authorization !== "string" ||
			!timingSafeEqual(expected, createHash("sha256").update(authorization).digest())
		) {
			request.resume()
			send(401)
			return
		}
		if (
			request.method !== "POST" ||
			!["/v1/put", "/v1/get", "/v1/delete"].includes(request.url ?? "")
		) {
			request.resume()
			send(404)
			return
		}
		if (active >= maximum) {
			request.resume()
			send(503)
			return
		}
		if (Number(request.headers["content-length"] ?? 0) > MAX_REQUEST) {
			request.resume()
			send(413)
			return
		}
		active++
		const controller = new AbortController()
		const expire = setTimeout(() => {
			controller.abort()
			send(504)
			request.destroy()
		}, timeout)
		expire.unref()
		request.once("aborted", () => controller.abort())
		response.once("close", () => {
			if (!response.writableFinished) controller.abort()
		})
		try {
			const { record, bytes } = await readPacket(request)
			assertMirrorReference(record)
			controller.signal.throwIfAborted()
			if (request.url === "/v1/put") {
				assertMirrorObject(record as MirrorObject, bytes)
				await options.provider.put(record as MirrorObject, bytes, controller.signal)
				send(204)
			} else {
				if (bytes.length) throw new Error("Unexpected content")
				if (request.url === "/v1/delete") {
					await options.provider.delete(record, controller.signal)
					send(204)
				} else {
					if (
						!Number.isSafeInteger(record.maxBytes) ||
						record.maxBytes < 0 ||
						record.maxBytes > MAX_BYTES
					)
						throw new Error("Invalid read limit")
					const content = await options.provider.get(record, record.maxBytes, controller.signal)
					if (content.length > record.maxBytes) throw new Error("Read limit exceeded")
					if (!response.writableEnded)
						response
							.writeHead(200, {
								"content-type": "application/octet-stream",
								"content-length": content.length,
							})
							.end(content)
				}
			}
		} catch (error) {
			const failure = error as { name?: string; code?: string; status?: number }
			if (failure.name === "NotFound" || failure.code === "ENOENT") send(404)
			else if (controller.signal.aborted) send(504)
			else if (failure.status === 413) send(413)
			else send(400)
		} finally {
			clearTimeout(expire)
			active--
		}
	}
	return createServer((request, response) => {
		void handleRequest(request, response).catch(() => {
			if (!response.writableEnded) response.writeHead(500).end()
		})
	})
}

if (require.main === module) {
	void (async () => {
		const root = process.env.LOCAL_STORAGE_PATH || "/data/files"
		const port = Number(process.env.LOCAL_STORAGE_PORT || 8002)
		if (!Number.isInteger(port) || port < 1 || port > 65535)
			throw new Error("Invalid local storage port")
		const configured = await createConfiguredLocalProvider({
			root,
			format: process.env.LOCAL_STORAGE_FORMAT,
			readableGroupId: process.env.LOCAL_STORAGE_READABLE_GID,
		})
		const server = createLocalStorageServer({
			token: process.env.LOCAL_STORAGE_TOKEN || "",
			...configured,
			root,
		})
		server.listen(port, "0.0.0.0", () => console.log("Private local file service is listening."))
		for (const signal of ["SIGTERM", "SIGINT"])
			process.once(signal, () => server.close(() => process.exit(0)))
	})().catch(() => {
		console.error("Private local file service configuration is invalid.")
		process.exitCode = 1
	})
}
