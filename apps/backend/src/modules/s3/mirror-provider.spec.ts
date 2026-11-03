import { createHash, randomUUID } from "node:crypto"
import { mkdtemp, realpath, rm } from "node:fs/promises"
import { tmpdir } from "node:os"
import path from "node:path"
import { Readable } from "node:stream"
import type { S3Client } from "@aws-sdk/client-s3"

import { LocalStorage } from "./local-storage"
import { LocalGenerationProvider, type MirrorObject } from "./mirror-provider"
import { MIRROR_CLOUD_PREFIX, S3GenerationProvider } from "./s3-generation-provider"

const png = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10, 1])
const key = "companies/company-a/profile/11111111-1111-4111-8111-111111111111.png"
function object(bytes = png, logicalKey = key, contentType = "image/png"): MirrorObject {
	return {
		key: logicalKey,
		generation: randomUUID(),
		size: bytes.length,
		sha256: createHash("sha256").update(bytes).digest("hex"),
		contentType,
		metadata: { originalName: "private-source-name" },
	}
}
const signal = () => new AbortController().signal

describe("immutable local generations", () => {
	let root: string
	beforeEach(async () => {
		root = await mkdtemp(path.join(await realpath(tmpdir()), "storage-generation-test-"))
	})
	afterEach(async () => {
		await rm(root, { recursive: true, force: true })
	})
	it("keeps two generations of the same logical key independent", async () => {
		const provider = new LocalGenerationProvider(root)
		const first = object(),
			secondBytes = Buffer.concat([png, Buffer.from("new")]),
			second = object(secondBytes)
		await provider.put(first, png, signal())
		await provider.put(second, secondBytes, signal())
		expect(await provider.get(first, 100, signal())).toEqual(png)
		expect(await provider.get(second, 100, signal())).toEqual(secondBytes)
		await provider.delete(first, signal())
		await expect(provider.get(first, 100, signal())).rejects.toMatchObject({ name: "NotFound" })
		expect(await provider.get(second, 100, signal())).toEqual(secondBytes)
	})
	it("preserves legacy local reads without generation path changes", async () => {
		await new LocalStorage(root).put(png, key, "image/png")
		const provider = new LocalGenerationProvider(root),
			legacy = { key, generation: null }
		expect(await provider.get(legacy, 100, signal())).toEqual(png)
		await provider.delete(legacy, signal())
		await expect(provider.get(legacy, 100, signal())).rejects.toMatchObject({ name: "NotFound" })
	})
	it("keeps the generated PDF size policy based on its logical key", async () => {
		const bytes = Buffer.concat([Buffer.from("%PDF-1.7\n"), Buffer.alloc(5 * 1024 * 1024, 32)])
		const record = object(bytes, "invoices/company-a/42/service-invoice.pdf", "application/pdf")
		const provider = new LocalGenerationProvider(root)
		await provider.put(record, bytes, signal())
		expect(
			createHash("sha256")
				.update(await provider.get(record, 20 * 1024 * 1024, signal()))
				.digest("hex")
		).toBe(record.sha256)
		await expect(provider.get(record, 5 * 1024 * 1024, signal())).rejects.toThrow("size")
	})
	it("rejects traversal, altered bytes and aborted requests before writing", async () => {
		const provider = new LocalGenerationProvider(root),
			record = object()
		await expect(
			provider.put({ ...record, generation: "../outside" }, png, signal())
		).rejects.toThrow("generation")
		await expect(provider.put({ ...record, key: "../../outside" }, png, signal())).rejects.toThrow(
			"key"
		)
		await expect(provider.put(record, Buffer.from("altered"), signal())).rejects.toThrow(
			"integrity"
		)
		const controller = new AbortController()
		controller.abort()
		await expect(provider.put(record, png, controller.signal)).rejects.toThrow()
		await expect(provider.get(record, 100, signal())).rejects.toMatchObject({ name: "NotFound" })
	})
})

describe("immutable cloud generations", () => {
	const send = jest.fn()
	const connection = () => ({ client: { send } as unknown as S3Client, bucket: "shared-bucket" })
	beforeEach(() => send.mockReset())
	it("conditionally creates a managed immutable object with a content checksum", async () => {
		send.mockResolvedValue({})
		const provider = new S3GenerationProvider(connection),
			record = object()
		await provider.put(record, png, signal())
		const [command, options] = send.mock.calls[0]!
		expect(command.input).toMatchObject({
			Bucket: "shared-bucket",
			Key: `${MIRROR_CLOUD_PREFIX}${record.generation}`,
			IfNoneMatch: "*",
			ChecksumSHA256: Buffer.from(record.sha256, "hex").toString("base64"),
			CacheControl: "private, no-store",
		})
		expect(command.input.Metadata).toEqual({
			"qcas-generation": record.generation,
			"qcas-sha256": record.sha256,
		})
		expect(options.abortSignal).toBeInstanceOf(AbortSignal)
		expect(command.input.Key).not.toBe(key)
	})
	it("recognizes an already committed identical retry only after reading and hashing it", async () => {
		send
			.mockRejectedValueOnce(Object.assign(new Error("exists"), { name: "PreconditionFailed" }))
			.mockResolvedValueOnce({ Body: Readable.from([png]), ContentLength: png.length })
		const record = object()
		await expect(
			new S3GenerationProvider(connection).put(record, png, signal())
		).resolves.toBeUndefined()
		expect(send.mock.calls[1]![0].input.Key).toBe(`${MIRROR_CLOUD_PREFIX}${record.generation}`)
	})
	it("refuses conflicting bytes at an existing generation key", async () => {
		send.mockRejectedValueOnce({ $metadata: { httpStatusCode: 412 } }).mockResolvedValueOnce({
			Body: Readable.from([Buffer.alloc(png.length)]),
			ContentLength: png.length,
		})
		await expect(new S3GenerationProvider(connection).put(object(), png, signal())).rejects.toThrow(
			"conflicts"
		)
	})
	it("bounds streamed bytes even when ContentLength is false and closes the stream", async () => {
		const body = Readable.from([png, png])
		send.mockResolvedValue({ Body: body, ContentLength: 1 })
		await expect(
			new S3GenerationProvider(connection).get(object(), png.length, signal())
		).rejects.toThrow("size")
		expect(body.destroyed).toBe(true)
	})
	it("cancels an unresponsive body stream after headers have arrived", async () => {
		const body = new Readable({ read() {} })
		send.mockResolvedValue({ Body: body })
		const controller = new AbortController(),
			pending = new S3GenerationProvider(connection).get(object(), 100, controller.signal)
		await new Promise(resolve => setImmediate(resolve))
		controller.abort()
		await expect(pending).rejects.toThrow("timed out")
		expect(body.destroyed).toBe(true)
	})
	it("deletes only the referenced physical generation and retains legacy keys exactly", async () => {
		send.mockResolvedValue({})
		const provider = new S3GenerationProvider(connection),
			record = object()
		await provider.delete(record, signal())
		await provider.delete({ key, generation: null }, signal())
		expect(send.mock.calls.map(([command]) => command.input.Key)).toEqual([
			`${MIRROR_CLOUD_PREFIX}${record.generation}`,
			key,
		])
	})
})
