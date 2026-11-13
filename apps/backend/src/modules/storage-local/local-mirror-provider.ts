import type { ConfigService } from "@nestjs/config"

import type { MirrorBlobProvider, MirrorObject, MirrorObjectReference } from "../s3/mirror-provider"

const MAX_HEADER = 65_536
const MAX_BYTES = 20 * 1024 * 1024

/** Separate-process local I/O lets a failed disk time out without holding the API. */
export class HttpLocalMirrorProvider implements MirrorBlobProvider {
	private readonly origin: string

	constructor(
		url: string,
		private readonly token: string
	) {
		const endpoint = new URL(url)
		if (
			!["http:", "https:"].includes(endpoint.protocol) ||
			endpoint.username ||
			endpoint.password ||
			endpoint.pathname !== "/" ||
			endpoint.search ||
			endpoint.hash
		)
			throw new Error("LOCAL_STORAGE_URL must be an HTTP or HTTPS origin")
		if (token.length < 32)
			throw new Error("LOCAL_STORAGE_TOKEN must contain at least 32 characters")
		this.origin = endpoint.origin
	}

	private async call(operation: string, input: object, signal: AbortSignal, bytes?: Buffer) {
		const header = Buffer.from(JSON.stringify(input))
		if (header.length > MAX_HEADER || (bytes?.length ?? 0) > MAX_BYTES)
			throw new Error("Local storage request is too large")
		const prefix = Buffer.alloc(4)
		prefix.writeUInt32BE(header.length)
		const response = await fetch(`${this.origin}/v1/${operation}`, {
			method: "POST",
			headers: {
				"authorization": `Bearer ${this.token}`,
				"content-type": "application/octet-stream",
			},
			body: Buffer.concat([prefix, header, bytes ?? Buffer.alloc(0)]),
			signal,
			redirect: "error",
		})
		if (!response.ok) {
			await response.body?.cancel()
			if (response.status === 404)
				throw Object.assign(new Error("Stored file not found"), { name: "NotFound" })
			throw new Error("The local file service is unavailable")
		}
		return response
	}

	async put(record: MirrorObject, bytes: Buffer, signal: AbortSignal) {
		const response = await this.call("put", record, signal, bytes)
		await response.body?.cancel()
	}

	async get(record: MirrorObjectReference, maxBytes: number, signal: AbortSignal) {
		if (!Number.isSafeInteger(maxBytes) || maxBytes < 0 || maxBytes > MAX_BYTES)
			throw new Error("Invalid local file size limit")
		const response = await this.call("get", { ...record, maxBytes }, signal)
		if (Number(response.headers.get("content-length") ?? 0) > maxBytes) {
			await response.body?.cancel()
			throw new Error("Stored file exceeds the permitted size")
		}
		if (!response.body) throw new Error("The local file response is incomplete")
		const reader = response.body.getReader()
		const chunks: Buffer[] = []
		let total = 0
		try {
			while (true) {
				const { value, done } = await reader.read()
				if (done) break
				total += value.length
				if (total > maxBytes) throw new Error("Stored file exceeds the permitted size")
				chunks.push(Buffer.from(value))
			}
			return Buffer.concat(chunks)
		} catch (error) {
			await reader.cancel().catch(() => undefined)
			throw error
		} finally {
			reader.releaseLock()
		}
	}

	async delete(record: MirrorObjectReference, signal: AbortSignal) {
		const response = await this.call("delete", record, signal)
		await response.body?.cancel()
	}
}

export async function createLocalMirrorProvider(
	config: ConfigService
): Promise<MirrorBlobProvider> {
	const endpoint = config.get<string>("LOCAL_STORAGE_URL")
	if (endpoint)
		return new HttpLocalMirrorProvider(endpoint, config.get<string>("LOCAL_STORAGE_TOKEN") || "")
	const { createConfiguredLocalProvider } = await import("./local-provider-config")
	return (
		await createConfiguredLocalProvider({
			root: config.get<string>("LOCAL_STORAGE_PATH") || "/data/files",
			format: config.get<string>("LOCAL_STORAGE_FORMAT"),
			readableGroupId: config.get<string>("LOCAL_STORAGE_READABLE_GID"),
		})
	).provider
}
