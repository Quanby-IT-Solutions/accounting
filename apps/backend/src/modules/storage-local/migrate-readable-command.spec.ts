import { createHash, randomUUID } from "node:crypto"
import {
	chmod,
	link,
	lstat,
	mkdir,
	mkdtemp,
	readdir,
	readFile,
	realpath,
	rm,
	symlink,
	writeFile,
} from "node:fs/promises"
import os from "node:os"
import path from "node:path"

import { LocalStorage } from "../s3/local-storage"
import { LocalGenerationProvider, type MirrorObject } from "../s3/mirror-provider"
import {
	inventoryLegacyFiles,
	parseReadableMigrationArguments,
	runReadableMigrationCommand,
} from "./migrate-readable-command"
import { ReadableLocalProvider, readablePayloadPath } from "./readable-local-provider"

const png = Buffer.concat([
	Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
	Buffer.from("logo bytes"),
])
const pdf = Buffer.from("%PDF-1.7\nA purchase invoice, sample only\n%%EOF\n")
const hash = (bytes: Buffer | string) => createHash("sha256").update(bytes).digest("hex")
const gid = process.getgid?.() ?? 1000

describe("readable local storage migration command", () => {
	let directory: string
	let source: string
	let destination: string
	let args: string[]
	let legacy: LocalStorage
	let generations: LocalGenerationProvider
	let record: MirrorObject
	beforeEach(async () => {
		directory = await mkdtemp(path.join(await realpath(os.tmpdir()), "qcas-readable-migration-"))
		source = path.join(directory, "legacy")
		destination = path.join(directory, "staging")
		await mkdir(source, { mode: 0o700 })
		await mkdir(destination, { mode: 0o750 })
		await chmod(destination, 0o750)
		args = ["--source-root", source, "--destination-root", destination, "--group-id", String(gid)]
		legacy = new LocalStorage(source)
		generations = new LocalGenerationProvider(source)
		record = {
			key: "companies/client-a/supplier-invoices/supplier.pdf",
			generation: randomUUID(),
			size: pdf.length,
			sha256: hash(pdf),
			contentType: "application/pdf",
			metadata: { originalName: "November Supplier Invoice.pdf", owner: "client-a" },
		}
	})
	afterEach(async () => {
		jest.restoreAllMocks()
		await rm(directory, { recursive: true, force: true })
	})
	const markerPath = (root: string) => path.join(root, ".qcas", "migration-complete.json")

	it("uses the runtime group environment setting unless an explicit group flag overrides it", () => {
		const input = ["--source-root", "/source", "--destination-root", "/destination"]
		const environment = { LOCAL_STORAGE_READABLE_GID: "2345" }
		expect(parseReadableMigrationArguments(input, environment).groupId).toBe(2345)
		expect(
			parseReadableMigrationArguments([...input, "--group-id", "3456"], environment).groupId
		).toBe(3456)
	})

	it("previews every legacy and immutable generation without creating or modifying files", async () => {
		await legacy.put(png, "profile/old-logo.png", "image/png", { originalName: "Logo.png" })
		await generations.put(record, pdf, AbortSignal.timeout(1000))
		await generations.put({ ...record, generation: randomUUID() }, pdf, AbortSignal.timeout(1000))
		await rm(destination, { recursive: true })
		const before = await inventoryLegacyFiles(source)
		const result = await runReadableMigrationCommand(args)
		expect(result).toMatchObject({ status: "preview", fileCount: 3, issueCount: 0 })
		expect(await inventoryLegacyFiles(source)).toEqual(before)
		await expect(lstat(destination)).rejects.toMatchObject({ code: "ENOENT" })
	})

	it("converts all physical generations into directly readable verified bytes and private metadata", async () => {
		await legacy.put(png, "profile/old-logo.png", "image/png", {
			originalName: "Original Logo.png",
		})
		await generations.put(record, pdf, AbortSignal.timeout(1000))
		const previous = {
			...record,
			generation: randomUUID(),
			metadata: { originalName: "Previous Invoice.pdf" },
		}
		await generations.put(previous, pdf, AbortSignal.timeout(1000))
		const before = await inventoryLegacyFiles(source)
		const result = await runReadableMigrationCommand([...args, "--execute"])
		expect(result).toMatchObject({
			status: "complete",
			fileCount: 3,
			sourceFingerprint: before.sourceFingerprint,
		})
		expect(await inventoryLegacyFiles(source)).toEqual(before)
		const provider = new ReadableLocalProvider(destination, { groupId: gid })
		for (const file of before.files) {
			const raw = path.join(destination, readablePayloadPath(file.record))
			expect(hash(await readFile(raw))).toBe(file.record.sha256)
			expect((await lstat(raw)).mode & 0o777).toBe(0o640)
			expect((await lstat(path.dirname(raw))).mode & 0o777).toBe(0o750)
			expect(await provider.getMetadata(file.record, AbortSignal.timeout(1000))).toMatchObject(
				file.record
			)
		}
		expect(await readFile(path.join(destination, readablePayloadPath(record)))).toEqual(pdf)
		const marker = JSON.parse(await readFile(markerPath(destination), "utf8"))
		expect(marker).toMatchObject({
			version: 1,
			format: "readable-v1",
			fileCount: 3,
			sourceFingerprint: before.sourceFingerprint,
		})
		expect(Number.isFinite(Date.parse(marker.completedAt))).toBe(true)
		expect((await lstat(markerPath(destination))).mode & 0o777).toBe(0o600)
		expect((await lstat(path.join(destination, ".qcas"))).mode & 0o777).toBe(0o700)
		expect(await runReadableMigrationCommand([...args, "--verify-only"])).toMatchObject({
			status: "verified",
			fileCount: 3,
		})
	})

	it("resumes an interrupted staged conversion and verifies duplicates without losing source metadata", async () => {
		await generations.put(record, pdf, AbortSignal.timeout(1000))
		await runReadableMigrationCommand([...args, "--execute"])
		const raw = path.join(destination, readablePayloadPath(record))
		const previous = await lstat(raw)
		await rm(markerPath(destination))
		expect(await runReadableMigrationCommand([...args, "--execute"])).toMatchObject({
			status: "complete",
			fileCount: 1,
		})
		expect((await lstat(raw)).ino).toBe(previous.ino)
	})

	it("permits deleting the old private root and destination-only readiness/verification after new writes or deletions", async () => {
		await generations.put(record, pdf, AbortSignal.timeout(1000))
		await runReadableMigrationCommand([...args, "--execute"])
		const provider = new ReadableLocalProvider(destination, { groupId: gid })
		await provider.delete(record, AbortSignal.timeout(1000))
		const newer = { ...record, generation: randomUUID(), metadata: { originalName: "New.pdf" } }
		await provider.put(newer, pdf, AbortSignal.timeout(1000))
		await rm(source, { recursive: true })
		const destinationArgs = ["--destination-root", destination, "--group-id", String(gid)]
		expect(await runReadableMigrationCommand([...destinationArgs, "--check-ready"])).toEqual({
			status: "ready",
		})
		expect(await runReadableMigrationCommand([...destinationArgs, "--verify-only"])).toMatchObject({
			status: "verified",
			fileCount: 1,
		})
		expect(JSON.parse(await readFile(markerPath(destination), "utf8")).fileCount).toBe(1)
	})

	it("supports a verified empty source without network or database access", async () => {
		expect(await runReadableMigrationCommand([...args, "--execute"])).toMatchObject({
			status: "complete",
			fileCount: 0,
		})
		expect(await runReadableMigrationCommand([...args, "--verify-only"])).toMatchObject({
			status: "verified",
			fileCount: 0,
		})
	})

	it("refuses a pre-existing browser export instead of adopting, chmodding or overwriting it", async () => {
		const oldExport = path.join(destination, "Company Logo.png")
		await writeFile(oldExport, png)
		await expect(runReadableMigrationCommand([...args, "--execute"])).rejects.toThrow()
		expect(await readFile(oldExport)).toEqual(png)
		await expect(lstat(markerPath(destination))).rejects.toMatchObject({ code: "ENOENT" })
	})

	it("rejects a staged destination bound to a different source without altering its checkpoint", async () => {
		await runReadableMigrationCommand([...args, "--execute"])
		const statePath = path.join(destination, ".qcas", "migration-state.json")
		const checkpoint = await readFile(statePath)
		const marker = await readFile(markerPath(destination))
		await legacy.put(png, "profile/another.png", "image/png")
		await expect(runReadableMigrationCommand([...args, "--execute"])).rejects.toThrow(
			"MIGRATION_DESTINATION_BINDING_MISMATCH"
		)
		expect(await readFile(statePath)).toEqual(checkpoint)
		expect(await readFile(markerPath(destination))).toEqual(marker)
	})

	it("removes prior activation proof before rejecting a symlink in staged payloads", async () => {
		await generations.put(record, pdf, AbortSignal.timeout(1000))
		await runReadableMigrationCommand([...args, "--execute"])
		const raw = path.join(destination, readablePayloadPath(record))
		const other = path.join(directory, "unrelated.pdf")
		await writeFile(other, pdf)
		await rm(raw)
		await symlink(other, raw)
		await expect(runReadableMigrationCommand([...args, "--execute"])).rejects.toThrow()
		expect(await readFile(other)).toEqual(pdf)
		await expect(lstat(markerPath(destination))).rejects.toMatchObject({ code: "ENOENT" })
	})

	it("detects a source change during copying and never issues activation proof", async () => {
		await generations.put(record, pdf, AbortSignal.timeout(1000))
		const put = ReadableLocalProvider.prototype.put
		jest.spyOn(ReadableLocalProvider.prototype, "put").mockImplementationOnce(async function (
			this: ReadableLocalProvider,
			...input
		) {
			await put.apply(this, input)
			await legacy.put(png, "profile/added-while-copying.png", "image/png")
		})
		await expect(runReadableMigrationCommand([...args, "--execute"])).rejects.toThrow(
			"MIGRATION_SOURCE_CHANGED"
		)
		await expect(lstat(markerPath(destination))).rejects.toMatchObject({ code: "ENOENT" })
	})

	it.each([
		[
			"unknown",
			async (root: string) => writeFile(path.join(root, "unknown-private-copy.pdf"), pdf),
		],
		[
			"temporary",
			async (root: string) => writeFile(path.join(root, `.upload-${randomUUID()}`), pdf),
		],
		[
			"invalid-generation",
			async (root: string) => mkdir(path.join(root, ".mirror", "invalid"), { recursive: true }),
		],
		[
			"symlink",
			async (root: string) => symlink("missing", path.join(root, `${"a".repeat(64)}.qafile`)),
		],
		[
			"corrupt-envelope",
			async (root: string) =>
				writeFile(path.join(root, `${"b".repeat(64)}.qafile`), Buffer.from("QAFILE1\n0000invalid")),
		],
	] as const)(
		"reports %s entries as incomplete and never silently skips private copies",
		async (_label, arrange) => {
			await arrange(source)
			const result = await runReadableMigrationCommand([...args, "--execute"])
			expect(result).toMatchObject({ status: "incomplete", issueCount: 1 })
			expect(await readdir(destination)).toEqual([])
			await expect(lstat(markerPath(destination))).rejects.toMatchObject({ code: "ENOENT" })
		}
	)

	it("rejects hardlinked envelopes and malformed metadata before allocating unbounded content", async () => {
		await legacy.put(png, "profile/logo.png", "image/png")
		const filename = path.join(source, `${hash("profile/logo.png")}.qafile`)
		await link(filename, path.join(directory, "extra-link"))
		expect((await inventoryLegacyFiles(source)).issues).toHaveLength(1)
		await rm(path.join(directory, "extra-link"))
		const prefix = Buffer.alloc(12)
		Buffer.from("QAFILE1\n").copy(prefix)
		prefix.writeUInt32BE(65_537, 8)
		await writeFile(filename, prefix)
		expect((await inventoryLegacyFiles(source)).issues).toHaveLength(1)
	})

	it("rejects a valid envelope under another key hash and rejects MIME/active-PDF corruption", async () => {
		await legacy.put(png, "profile/logo.png", "image/png")
		const original = path.join(source, `${hash("profile/logo.png")}.qafile`)
		const wrong = path.join(source, `${"c".repeat(64)}.qafile`)
		await writeFile(wrong, await readFile(original))
		expect((await inventoryLegacyFiles(source)).issues).toEqual([
			{ code: "MIGRATION_FILENAME_MISMATCH", pathHash: hash(path.basename(wrong)) },
		])
		await rm(wrong)
		const body = Buffer.from("%PDF-1.7\n/JavaScript <<>>\n%%EOF")
		const key = "supplier-invoices/active.pdf"
		const header = Buffer.from(
			JSON.stringify({
				key,
				size: body.length,
				contentType: "application/pdf",
				lastModified: new Date().toISOString(),
			})
		)
		const prefix = Buffer.alloc(12)
		Buffer.from("QAFILE1\n").copy(prefix)
		prefix.writeUInt32BE(header.length, 8)
		await writeFile(path.join(source, `${hash(key)}.qafile`), Buffer.concat([prefix, header, body]))
		expect((await inventoryLegacyFiles(source)).issues).toHaveLength(1)
	})

	it("rejects root symlinks and unsafe destination permissions without changing them", async () => {
		await chmod(destination, 0o700)
		await expect(runReadableMigrationCommand(args)).rejects.toThrow(
			"MIGRATION_DESTINATION_PERMISSIONS"
		)
		expect((await lstat(destination)).mode & 0o777).toBe(0o700)
		const alias = path.join(directory, "alias")
		await symlink(source, alias)
		await expect(
			runReadableMigrationCommand(["--source-root", alias, "--destination-root", destination])
		).rejects.toThrow()
	})

	it.each(
		[
			[],
			["--source-root", "/source", "--destination-root", "/source/target"],
			["--source-root", "/source", "--destination-root", "/target", "--execute", "--verify-only"],
			["--source-root", "/source", "--destination-root", "/target", "--group-id", "-1"],
			["--source-root", "/source", "--destination-root", "/target/../target"],
			["--source-root", "/source", "--destination-root", "/target", "--unknown"],
		].map(input => [input])
	)("rejects unsafe or ambiguous arguments %j", input => {
		expect(() => parseReadableMigrationArguments(input as string[])).toThrow()
	})
})
