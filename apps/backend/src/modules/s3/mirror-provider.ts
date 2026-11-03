import { createHash } from "node:crypto"
import path from "node:path"

import type { MirrorGeneration } from "../storage-mirror/mirror-manifest"
import { assertLocalStorageKey, assertReadLimit, LocalStorage } from "./local-storage"

export interface MirrorObjectReference {
	key: string
	/** Null references an object written before mirroring was enabled. */
	generation: string | null
}

export interface MirrorObject extends MirrorObjectReference {
	generation: string
	size: number
	sha256: string
	contentType: string
	metadata?: Record<string, string>
}

export interface MirrorBlobProvider {
	put(record: MirrorObject, bytes: Buffer, signal: AbortSignal): Promise<void>
	get(record: MirrorObjectReference, maxBytes: number, signal: AbortSignal): Promise<Buffer>
	delete(record: MirrorObjectReference, signal: AbortSignal): Promise<void>
}

const GENERATION = /^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/i

export function assertMirrorReference(record: MirrorObjectReference) {
	assertLocalStorageKey(record.key)
	if (record.generation !== null && !GENERATION.test(record.generation))
		throw new Error("Invalid storage generation")
}

export function assertMirrorObject(record: MirrorObject, bytes: Buffer) {
	assertMirrorReference(record)
	if (
		!record.generation ||
		bytes.length !== record.size ||
		createHash("sha256").update(bytes).digest("hex") !== record.sha256
	)
		throw new Error("Storage mirror content failed its integrity check")
}

export function generationObject(record: MirrorGeneration): MirrorObject {
	if (record.operation !== "put" || !record.sha256 || !record.contentType)
		throw new Error("Storage generation has no file content")
	return {
		key: record.key,
		generation: record.generation,
		size: record.size,
		sha256: record.sha256,
		contentType: record.contentType,
		...(record.metadata ? { metadata: record.metadata } : {}),
	}
}

/** Each immutable generation has its own envelope, retaining logical key policy. */
export class LocalGenerationProvider implements MirrorBlobProvider {
	constructor(private readonly root: string) {}

	private storage(record: MirrorObjectReference) {
		assertMirrorReference(record)
		return new LocalStorage(
			record.generation ? path.join(this.root, ".mirror", record.generation) : this.root
		)
	}

	async put(record: MirrorObject, bytes: Buffer, signal: AbortSignal) {
		signal.throwIfAborted()
		assertMirrorObject(record, bytes)
		await this.storage(record).put(bytes, record.key, record.contentType, record.metadata)
		signal.throwIfAborted()
	}

	async get(record: MirrorObjectReference, maxBytes: number, signal: AbortSignal) {
		signal.throwIfAborted()
		assertReadLimit(maxBytes)
		const bytes = await this.storage(record).getFile(record.key, maxBytes)
		signal.throwIfAborted()
		return bytes
	}

	async delete(record: MirrorObjectReference, signal: AbortSignal) {
		signal.throwIfAborted()
		await this.storage(record).deleteFile(record.key)
		signal.throwIfAborted()
	}
}
