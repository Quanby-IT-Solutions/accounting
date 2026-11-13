import { createHash, randomUUID } from "node:crypto"
import {
	chmod,
	link,
	mkdir,
	mkdtemp,
	readdir,
	readFile,
	realpath,
	rm,
	stat,
	symlink,
	unlink,
	writeFile,
} from "node:fs/promises"
import { tmpdir } from "node:os"
import path from "node:path"

import type { MirrorObject } from "../s3/mirror-provider"
import {
	ReadableLocalProvider,
	readablePayloadPath,
	type ReadableLocalObject,
} from "./readable-local-provider"

const png = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10, 1])
const key = "companies/company-a/profile/11111111-1111-4111-8111-111111111111.png"
const signal = () => new AbortController().signal
const hash = (bytes: Buffer | string) => createHash("sha256").update(bytes).digest("hex")
const object = (bytes = png, logicalKey = key, contentType = "image/png"): MirrorObject => ({
	key: logicalKey,
	generation: randomUUID(),
	size: bytes.length,
	sha256: hash(bytes),
	contentType,
	metadata: { originalName: "Company logo.png", uploadedAt: "2026-11-13T00:00:00.000Z" },
})

describe("readable local runtime storage", () => {
	let parent: string, root: string, provider: ReadableLocalProvider
	beforeEach(async () => {
		parent = await mkdtemp(path.join(await realpath(tmpdir()), "readable-storage-test-"))
		root = path.join(parent, "store")
		provider = new ReadableLocalProvider(root)
	})
	afterEach(async () => {
		await rm(parent, { recursive: true, force: true })
	})
	const pointer = (record: ReadableLocalObject) =>
		path.join(root, ".qcas", record.generation ?? "legacy", `${hash(record.key)}.json`)

	it("writes ordinary raw images with readable names and SFTP-readable private modes", async () => {
		const record = object()
		record.metadata = { originalname: "November company logo", uploadedAt: "2026-11-13" }
		await provider.put(record, png, signal())
		const metadata = await provider.getMetadata(record, signal())
		expect(metadata.payload).toContain("November company logo--")
		expect(metadata.payload).toMatch(/\.png$/)
		expect(await readFile(path.join(root, metadata.payload))).toEqual(png)
		expect(await provider.get(record, 100, signal())).toEqual(png)
		expect((await stat(root)).mode & 0o777).toBe(0o750)
		expect((await stat(path.dirname(path.join(root, metadata.payload)))).mode & 0o777).toBe(0o750)
		expect((await stat(path.join(root, metadata.payload))).mode & 0o777).toBe(0o640)
		expect((await stat(path.join(root, ".qcas"))).mode & 0o777).toBe(0o700)
		expect((await stat(pointer(record))).mode & 0o777).toBe(0o600)
		expect((await stat(path.join(root, metadata.payload))).gid).toBe(process.getgid?.())
		expect(await provider.verifyAll(signal())).toEqual({ fileCount: 1 })
	})

	it("retains separate generations and deleting an old generation cannot delete the new one", async () => {
		const first = object(),
			updated = Buffer.concat([png, Buffer.from("new")]),
			second = object(updated)
		await provider.put(first, png, signal())
		await provider.put(second, updated, signal())
		expect(await provider.get(first, 100, signal())).toEqual(png)
		expect(await provider.get(second, 100, signal())).toEqual(updated)
		await provider.delete(first, signal())
		await provider.delete(first, signal())
		await expect(provider.get(first, 100, signal())).rejects.toMatchObject({ name: "NotFound" })
		expect(await provider.get(second, 100, signal())).toEqual(updated)
		expect(await provider.verifyAll(signal())).toEqual({ fileCount: 1 })
	})

	it("cleans an exact generation sidecar when its raw parent folder is already gone", async () => {
		const record = object()
		await provider.put(record, png, signal())
		const metadata = await provider.getMetadata(record, signal())
		await rm(path.dirname(path.join(root, metadata.payload)), { recursive: true })
		await provider.delete(record, signal())
		await expect(readFile(pointer(record))).rejects.toMatchObject({ code: "ENOENT" })
		expect(await provider.verifyAll(signal())).toEqual({ fileCount: 0 })
	})

	it("imports and reads legacy null generations without changing their key or metadata", async () => {
		const record = {
			...object(),
			generation: null,
			lastModified: "2023-12-31T00:00:00.000Z",
		} as const
		await provider.importLegacy(record, png, signal())
		const metadata = await provider.getMetadata(record, signal())
		expect(metadata).toMatchObject(record)
		expect(metadata.payload).toContain("--legacy.png")
		expect(await provider.get(record, 100, signal())).toEqual(png)
		await provider.delete(record, signal())
		await expect(provider.get(record, 100, signal())).rejects.toMatchObject({ name: "NotFound" })
	})

	it("treats identical retries and concurrent requests as idempotent immutable writes", async () => {
		const record = object()
		await Promise.all([provider.put(record, png, signal()), provider.put(record, png, signal())])
		const before = await readFile(pointer(record))
		await provider.put(record, png, signal())
		expect(await readFile(pointer(record))).toEqual(before)
		expect(await provider.verifyAll(signal())).toEqual({ fileCount: 1 })
	})

	it("refuses changing bytes or metadata at an existing immutable generation", async () => {
		const record = object(),
			replacement = Buffer.concat([png, Buffer.from("changed")])
		await provider.put(record, png, signal())
		await expect(
			provider.put(
				{ ...record, size: replacement.length, sha256: hash(replacement) },
				replacement,
				signal()
			)
		).rejects.toThrow("conflicts")
		await expect(
			provider.put({ ...record, metadata: { originalName: "Other name.png" } }, png, signal())
		).rejects.toThrow("conflicts")
		expect(await provider.get(record, 100, signal())).toEqual(png)
	})

	it("repairs missing and corrupt raw bytes only using the same immutable validated content", async () => {
		const record = object()
		await provider.put(record, png, signal())
		const metadata = await provider.getMetadata(record, signal()),
			sidecar = await readFile(pointer(record))
		await unlink(path.join(root, metadata.payload))
		await provider.put(record, png, signal())
		expect(await provider.get(record, 100, signal())).toEqual(png)
		await writeFile(path.join(root, metadata.payload), Buffer.alloc(png.length))
		await expect(provider.get(record, 100, signal())).rejects.toThrow("integrity")
		await provider.put(record, png, signal())
		expect(await provider.get(record, 100, signal())).toEqual(png)
		expect(await readFile(pointer(record))).toEqual(sidecar)
	})

	it("adopts verified orphan bytes after an interrupted sidecar publication", async () => {
		const record = object()
		await provider.put(record, png, signal())
		const metadata = await provider.getMetadata(record, signal())
		await unlink(pointer(record))
		await expect(provider.verifyAll(signal())).rejects.toThrow("Untracked")
		await provider.put(record, png, signal())
		expect(await readFile(path.join(root, metadata.payload))).toEqual(png)
		expect(await provider.verifyAll(signal())).toEqual({ fileCount: 1 })
	})

	it("bounds generated PDFs using the logical key and preserves the PDF extension", async () => {
		const bytes = Buffer.concat([Buffer.from("%PDF-1.7\n"), Buffer.alloc(5 * 1024 * 1024, 32)])
		const record = object(bytes, "invoices/company-a/42/service-invoice.pdf", "application/pdf")
		record.metadata = { originalName: "Service invoice" }
		await provider.put(record, bytes, signal())
		expect((await provider.getMetadata(record, signal())).payload).toMatch(
			/Service invoice.*\.pdf$/
		)
		expect(hash(await provider.get(record, 20 * 1024 * 1024, signal()))).toBe(record.sha256)
		await expect(provider.get(record, 5 * 1024 * 1024, signal())).rejects.toThrow("size")
	})

	it("sanitizes hostile display filenames and keeps duplicate original names distinct", async () => {
		const first = object(),
			second = object(png, key.replace("11111111-1111", "22222222-2222"))
		first.metadata = second.metadata = { originalName: "../../outside\\Company\n\u202elogo.png" }
		await provider.put(first, png, signal())
		await provider.put(second, png, signal())
		const paths = [
			(await provider.getMetadata(first, signal())).payload,
			(await provider.getMetadata(second, signal())).payload,
		]
		expect(new Set(paths).size).toBe(2)
		for (const value of paths) {
			expect(value).not.toMatch(/[\\\n\u202e]/)
			expect(value.split("/")).not.toContain("..")
			expect(Buffer.byteLength(path.basename(value))).toBeLessThanOrEqual(255)
		}
	})

	it("refuses invalid keys, generations, unsupported bytes and pre-aborted writes", async () => {
		const record = object(),
			controller = new AbortController()
		controller.abort()
		await expect(provider.put(record, png, controller.signal)).rejects.toThrow()
		await expect(provider.put({ ...record, key: "../outside" }, png, signal())).rejects.toThrow(
			"key"
		)
		await expect(
			provider.put({ ...record, generation: "../outside" }, png, signal())
		).rejects.toThrow("generation")
		await expect(provider.put(record, Buffer.from("altered"), signal())).rejects.toThrow(
			"integrity"
		)
		const bad = Buffer.from("not an image"),
			badRecord = object(bad)
		await expect(provider.put(badRecord, bad, signal())).rejects.toThrow()
		expect(await readdir(parent)).toEqual([])
	})

	it("rejects symlink roots and parent components without touching outside data", async () => {
		const outside = path.join(parent, "outside")
		await mkdir(outside, { mode: 0o750 })
		await symlink(outside, root)
		await expect(provider.put(object(), png, signal())).rejects.toThrow()
		expect(await readdir(outside)).toEqual([])
	})

	it("rejects symlinked and hardlinked raw files during reads and attempted repairs", async () => {
		const record = object()
		await provider.put(record, png, signal())
		const payload = path.join(root, (await provider.getMetadata(record, signal())).payload),
			outside = path.join(parent, "outside.png")
		await writeFile(outside, png)
		await unlink(payload)
		await symlink(outside, payload)
		await expect(provider.get(record, 100, signal())).rejects.toThrow()
		await expect(provider.put(record, png, signal())).rejects.toThrow()
		await unlink(payload)
		await link(outside, payload)
		await expect(provider.get(record, 100, signal())).rejects.toThrow()
		await expect(provider.put(record, png, signal())).rejects.toThrow()
		expect(await readFile(outside)).toEqual(png)
	})

	it("rejects altered sidecar identity and sidecar links", async () => {
		const record = object()
		await provider.put(record, png, signal())
		const metadata = await provider.getMetadata(record, signal())
		await writeFile(pointer(record), JSON.stringify({ ...metadata, payload: "../../outside" }))
		await expect(provider.get(record, 100, signal())).rejects.toThrow("metadata")
		await expect(provider.put(record, png, signal())).rejects.toThrow("metadata")
		await unlink(pointer(record))
		const outside = path.join(parent, "outside.json")
		await writeFile(outside, JSON.stringify(metadata), { mode: 0o600 })
		await symlink(outside, pointer(record))
		await expect(provider.get(record, 100, signal())).rejects.toThrow()
		expect(await readFile(outside, "utf8")).toBe(JSON.stringify(metadata))
	})

	it("checks full storage coverage and accepts only known private migration controls", async () => {
		const record = object()
		await provider.put(record, png, signal())
		await writeFile(path.join(root, ".qcas", "migration-complete.json"), "{}", { mode: 0o600 })
		expect(await provider.verifyAll(signal())).toEqual({ fileCount: 1 })
		await writeFile(path.join(root, "untracked.png"), png, { mode: 0o640 })
		await expect(provider.verifyAll(signal())).rejects.toThrow("Untracked")
		await unlink(path.join(root, "untracked.png"))
		await writeFile(path.join(root, ".qcas", "unexpected.json"), "{}", { mode: 0o600 })
		await expect(provider.verifyAll(signal())).rejects.toThrow("Unknown")
	})

	it("does not silently relax ownership or permission changes", async () => {
		const record = object()
		await provider.put(record, png, signal())
		await chmod(root, 0o777)
		await expect(provider.get(record, 100, signal())).rejects.toThrow("permissions")
		await expect(provider.put(record, png, signal())).rejects.toThrow("permissions")
		expect((await stat(root)).mode & 0o777).toBe(0o777)
	})

	it("derives stable extensions and rejects unsupported readable object metadata", () => {
		expect(readablePayloadPath(object())).toMatch(/Company logo.*\.png$/)
		expect(() =>
			readablePayloadPath({ ...object(), contentType: "application/x-executable" })
		).toThrow("Unsupported")
		expect(() => new ReadableLocalProvider(root, { groupId: -1 })).toThrow("group")
	})

	it("preserves a valid maximum-size legacy header when the new sidecar adds fields", async () => {
		const record = {
			...object(),
			generation: null,
			lastModified: "2023-12-31T00:00:00.000Z",
		} as ReadableLocalObject & { generation: null }
		record.metadata = Object.fromEntries(
			Array.from({ length: 7 }, (_, index) => [`field${index}`, "x".repeat(8192)])
		)
		record.metadata.pad = ""
		const oldHeader = {
			key: record.key,
			size: record.size,
			contentType: record.contentType,
			lastModified: record.lastModified,
			metadata: record.metadata,
		}
		const remaining = 65_536 - Buffer.byteLength(JSON.stringify(oldHeader))
		expect(remaining).toBeLessThanOrEqual(8192)
		record.metadata.pad = "x".repeat(remaining)
		expect(Buffer.byteLength(JSON.stringify(oldHeader))).toBe(65_536)
		await provider.importLegacy(record, png, signal())
		expect((await readFile(pointer(record))).length).toBeGreaterThan(65_536)
		expect((await provider.getMetadata(record, signal())).metadata).toEqual(record.metadata)
		expect(await provider.get(record, 100, signal())).toEqual(png)
	})
})
