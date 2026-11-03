import { createHash } from "node:crypto"
import { Readable } from "node:stream"
import {
	DeleteObjectCommand,
	GetObjectCommand,
	PutObjectCommand,
	type S3Client,
} from "@aws-sdk/client-s3"

import { assertReadLimit } from "./local-storage"
import {
	assertMirrorObject,
	assertMirrorReference,
	type MirrorBlobProvider,
	type MirrorObject,
	type MirrorObjectReference,
} from "./mirror-provider"

export const MIRROR_CLOUD_PREFIX = "_qcas/mirror/v1/"

/** A generation never overwrites a different generation, including after a timeout. */
export class S3GenerationProvider implements MirrorBlobProvider {
	constructor(private readonly connection: () => { client: S3Client; bucket: string }) {}

	private key(record: MirrorObjectReference) {
		assertMirrorReference(record)
		return record.generation ? `${MIRROR_CLOUD_PREFIX}${record.generation}` : record.key
	}

	async put(record: MirrorObject, bytes: Buffer, signal: AbortSignal) {
		assertMirrorObject(record, bytes)
		signal.throwIfAborted()
		const { client, bucket } = this.connection()
		try {
			await client.send(
				new PutObjectCommand({
					Bucket: bucket,
					Key: this.key(record),
					Body: bytes,
					ContentType: record.contentType,
					ContentDisposition: ["application/pdf", "image/tiff"].includes(record.contentType)
						? "attachment"
						: "inline",
					CacheControl: "private, no-store",
					IfNoneMatch: "*",
					ChecksumSHA256: Buffer.from(record.sha256, "hex").toString("base64"),
					// User metadata belongs to the durable manifest. Keep the cloud
					// envelope ASCII and bounded below S3's metadata size limit.
					Metadata: { "qcas-generation": record.generation, "qcas-sha256": record.sha256 },
				}),
				{ abortSignal: signal }
			)
		} catch (error) {
			const failure = error as { name?: string; $metadata?: { httpStatusCode?: number } }
			if (failure?.name !== "PreconditionFailed" && failure?.$metadata?.httpStatusCode !== 412)
				throw error
			// A previous timed-out attempt may already have completed. Never
			// acknowledge a conflicting payload merely because a key exists.
			const existing = await this.get(record, record.size, signal)
			if (
				existing.length !== record.size ||
				createHash("sha256").update(existing).digest("hex") !== record.sha256
			)
				throw new Error("Storage generation conflicts with saved content")
		}
	}

	async get(record: MirrorObjectReference, maxBytes: number, signal: AbortSignal): Promise<Buffer> {
		assertReadLimit(maxBytes)
		signal.throwIfAborted()
		const { client, bucket } = this.connection()
		const result = await client.send(
			new GetObjectCommand({ Bucket: bucket, Key: this.key(record) }),
			{ abortSignal: signal }
		)
		const body = result.Body as Readable | undefined
		if (!body || typeof body[Symbol.asyncIterator] !== "function") {
			body?.destroy?.()
			throw new Error("Stored file has no readable content")
		}
		const abort = () => body.destroy(new Error("Storage request timed out"))
		signal.addEventListener("abort", abort, { once: true })
		try {
			signal.throwIfAborted()
			if ((result.ContentLength ?? 0) > maxBytes)
				throw new Error("Stored file exceeds the permitted size")
			const chunks: Buffer[] = []
			let size = 0
			for await (const chunk of body) {
				signal.throwIfAborted()
				const bytes = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk)
				size += bytes.length
				if (size > maxBytes) throw new Error("Stored file exceeds the permitted size")
				chunks.push(bytes)
			}
			return Buffer.concat(chunks)
		} finally {
			signal.removeEventListener("abort", abort)
			body.destroy()
		}
	}

	async delete(record: MirrorObjectReference, signal: AbortSignal) {
		signal.throwIfAborted()
		const { client, bucket } = this.connection()
		await client.send(new DeleteObjectCommand({ Bucket: bucket, Key: this.key(record) }), {
			abortSignal: signal,
		})
	}
}
