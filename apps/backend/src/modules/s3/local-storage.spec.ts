import { createHash } from "node:crypto"
import { mkdtempSync, rmSync, symlinkSync, writeFileSync } from "node:fs"
import fsPromises, {
	appendFile,
	lstat,
	mkdtemp,
	readdir,
	readFile,
	realpath,
	rename,
	rm,
	symlink,
	unlink,
	writeFile,
} from "node:fs/promises"
import { tmpdir } from "node:os"
import path from "node:path"

import { MAX_GENERATED_INVOICE_PDF_BYTES, MAX_UPLOAD_BYTES } from "../upload/upload-policy"
import { assertLocalStorageKey, LocalStorage } from "./local-storage"

const png = (text = "test") =>
	Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), Buffer.from(text)])
const filename = (root: string, key: string) =>
	path.join(root, `${createHash("sha256").update(key).digest("hex")}.qafile`)
const actualPlatform = Object.getOwnPropertyDescriptor(process, "platform")!
const directoryLinkType = process.platform === "win32" ? "junction" : "dir"

function supportsFileSymlinks() {
	if (process.platform !== "win32") return true
	const directory = mkdtempSync(path.join(tmpdir(), "accounting-symlink-check-"))
	try {
		const target = path.join(directory, "target")
		writeFileSync(target, "probe")
		symlinkSync(target, path.join(directory, "link"), "file")
		return true
	} catch (error) {
		if (["EPERM", "EACCES"].includes((error as NodeJS.ErrnoException).code ?? "")) return false
		throw error
	} finally {
		rmSync(directory, { recursive: true, force: true })
	}
}
const fileSymlinkIt = supportsFileSymlinks() ? it : it.skip

describe("private persistent local storage", () => {
	let temporary: string
	let root: string
	let storage: LocalStorage
	beforeEach(async () => {
		temporary = await mkdtemp(path.join(await realpath(tmpdir()), "accounting-storage-"))
		root = path.join(temporary, "files")
		storage = new LocalStorage(root)
	})
	afterEach(async () => {
		Object.defineProperty(process, "platform", actualPlatform)
		jest.restoreAllMocks()
		await rm(temporary, { recursive: true, force: true })
	})

	it("persists private bytes and metadata across new service instances", async () => {
		const key = "companies/a/profile/image.png"
		await storage.put(png(), key, "image/png", { originalName: "original.png", owner: "a" })
		const restarted = new LocalStorage(root)
		expect(await restarted.getFile(key, 100)).toEqual(png())
		expect(await restarted.getFileMetadata(key)).toEqual({
			size: png().length,
			contentType: "image/png",
			lastModified: expect.any(Date),
			metadata: { originalName: "original.png", owner: "a" },
		})
		if (process.platform !== "win32") {
			expect((await lstat(root)).mode & 0o777).toBe(0o700)
			expect((await lstat(filename(root, key))).mode & 0o777).toBe(0o600)
		}
		expect(await readdir(root)).toEqual([path.basename(filename(root, key))])
	})

	it("keeps file sync and supports writes and deletion when Windows cannot sync directories", async () => {
		Object.defineProperty(process, "platform", { ...actualPlatform, value: "win32" })
		const actualOpen = fsPromises.open
		const fileSync = jest.fn()
		const directorySync = jest.fn()
		jest.spyOn(fsPromises, "open").mockImplementation(async (...args) => {
			const handle = await actualOpen(...args)
			if ((await handle.stat()).isDirectory()) {
				jest.spyOn(handle, "sync").mockImplementation(async () => {
					directorySync()
					throw Object.assign(new Error("Unsupported directory flush"), { code: "EPERM" })
				})
			} else {
				const actualSync = handle.sync.bind(handle)
				jest.spyOn(handle, "sync").mockImplementation(async () => {
					fileSync()
					await actualSync()
				})
			}
			return handle
		})
		await storage.put(png(), "durable.png", "image/png")
		expect(fileSync).toHaveBeenCalledTimes(1)
		expect(await new LocalStorage(root).getFile("durable.png", 100)).toEqual(png())
		await storage.deleteFile("durable.png")
		expect(directorySync).toHaveBeenCalledTimes(2)
		expect(await storage.fileExists("durable.png")).toBe(false)
	})

	it("propagates Windows file flush failures and removes the uncommitted upload", async () => {
		Object.defineProperty(process, "platform", { ...actualPlatform, value: "win32" })
		const actualOpen = fsPromises.open
		jest.spyOn(fsPromises, "open").mockImplementation(async (...args) => {
			const handle = await actualOpen(...args)
			if ((await handle.stat()).isFile())
				jest
					.spyOn(handle, "sync")
					.mockRejectedValue(Object.assign(new Error("File flush failed"), { code: "EPERM" }))
			return handle
		})
		await expect(storage.put(png(), "failed.png", "image/png")).rejects.toMatchObject({
			code: "EPERM",
		})
		expect(await readdir(root)).toEqual([])
	})

	it.each([
		["win32", "EIO"],
		["darwin", "EPERM"],
	] as const)("propagates %s directory sync error %s", async (platform, code) => {
		Object.defineProperty(process, "platform", { ...actualPlatform, value: platform })
		const actualOpen = fsPromises.open
		jest.spyOn(fsPromises, "open").mockImplementation(async (...args) => {
			const handle = await actualOpen(...args)
			if ((await handle.stat()).isDirectory())
				jest
					.spyOn(handle, "sync")
					.mockRejectedValue(Object.assign(new Error("Directory flush failed"), { code }))
			return handle
		})
		await expect(storage.put(png(), "failure.png", "image/png")).rejects.toMatchObject({ code })
	})

	it("retries transient Windows rename contention without changing the stored bytes", async () => {
		Object.defineProperty(process, "platform", { ...actualPlatform, value: "win32" })
		const actualRename = fsPromises.rename
		const renameAttempt = jest
			.spyOn(fsPromises, "rename")
			.mockRejectedValueOnce(Object.assign(new Error("Sharing violation"), { code: "EPERM" }))
			.mockRejectedValueOnce(Object.assign(new Error("Busy destination"), { code: "EBUSY" }))
			.mockImplementation(actualRename)
		await storage.put(png("retained"), "retry.png", "image/png")
		expect(renameAttempt).toHaveBeenCalledTimes(3)
		expect(await storage.getFile("retry.png", 100)).toEqual(png("retained"))
		expect((await readdir(root)).some(name => name.startsWith(".upload-"))).toBe(false)
	})

	it.each([
		["win32", "EPERM", 6],
		["win32", "EIO", 1],
		["darwin", "EPERM", 1],
	] as const)(
		"propagates permanent %s rename error %s after %i attempts",
		async (platform, code, attempts) => {
			Object.defineProperty(process, "platform", { ...actualPlatform, value: platform })
			const renameAttempt = jest
				.spyOn(fsPromises, "rename")
				.mockRejectedValue(Object.assign(new Error("Rename failed"), { code }))
			await expect(storage.put(png(), "failed.png", "image/png")).rejects.toMatchObject({ code })
			expect(renameAttempt).toHaveBeenCalledTimes(attempts)
			expect(await readdir(root)).toEqual([])
		}
	)

	it("supports bounded prefix listing, copying, existence and idempotent deletion", async () => {
		await storage.put(png("z"), "companies/a/z.png", "image/png", { tag: "z" })
		await storage.put(png("a"), "companies/a/a.png", "image/png")
		await storage.put(png("b"), "companies/b/b.png", "image/png")
		expect(await storage.listFiles("companies/a/", 1)).toEqual(["companies/a/a.png"])
		expect(await storage.listFiles("", 1000)).toHaveLength(3)
		await storage.copyFile("companies/a/z.png", "companies/a/copy.png")
		expect(await storage.getFile("companies/a/copy.png", 100)).toEqual(png("z"))
		expect((await storage.getFileMetadata("companies/a/copy.png")).metadata).toEqual({ tag: "z" })
		await storage.copyFile("companies/a/copy.png", "companies/a/copy.png")
		expect(await storage.getFile("companies/a/copy.png", 100)).toEqual(png("z"))
		expect((await storage.getFileMetadata("companies/a/copy.png")).metadata).toEqual({ tag: "z" })
		expect(await storage.fileExists("companies/a/copy.png")).toBe(true)
		await storage.deleteFile("companies/a/copy.png")
		await storage.deleteFile("companies/a/copy.png")
		expect(await storage.fileExists("companies/a/copy.png")).toBe(false)
		await expect(storage.getFile("missing.png", 100)).rejects.toMatchObject({ name: "NotFound" })
	})

	it.each([
		"/etc/passwd",
		"../escape.png",
		"company/../escape.png",
		"company/./image.png",
		"company//image.png",
		"company/image.png/",
		"C:/image.png",
		"C:\\image.png",
		"\\\\server\\image.png",
		"company/%2e%2e/image.png",
		"company/%252e%252e/image.png",
		"company/image.png?x=1",
		"company/image.png#x",
		"company/\0image.png",
		"company/\nimage.png",
		"",
	])("rejects unsafe logical key %p before filesystem access", async key => {
		await expect(storage.put(png(), key, "image/png")).rejects.toThrow("Invalid storage key")
		await expect(storage.getFile(key, 100)).rejects.toThrow("Invalid storage key")
		await expect(storage.deleteFile(key)).rejects.toThrow("Invalid storage key")
		await expect(storage.copyFile("valid.png", key)).rejects.toThrow("Invalid storage key")
	})

	it("allows internal prefix boundaries and legacy names without normalizing keys", () => {
		expect(assertLocalStorageKey("", true)).toBe("")
		expect(assertLocalStorageKey("companies/a/", true)).toBe("companies/a/")
		expect(assertLocalStorageKey("supplier-invoices/original invoice.pdf")).toBe(
			"supplier-invoices/original invoice.pdf"
		)
		expect(() => assertLocalStorageKey("companies/../", true)).toThrow()
	})

	it("enforces supported content, MIME, active-PDF and upload byte limits", async () => {
		await expect(storage.put(Buffer.from("<html>"), "test.png", "image/png")).rejects.toThrow()
		await expect(storage.put(png(), "test.png", "image/jpeg")).rejects.toThrow()
		await expect(
			storage.put(Buffer.from("%PDF-1.7 /OpenAction"), "test.pdf", "application/pdf")
		).rejects.toThrow("Active PDF")
		await expect(
			storage.put(Buffer.concat([png(), Buffer.alloc(MAX_UPLOAD_BYTES)]), "test.png", "image/png")
		).rejects.toThrow("5 MB")
		expect(await storage.fileExists("test.png")).toBe(false)
	})

	it("permits bounded generated PDFs while keeping other keys and content at 5 MiB", async () => {
		const pdf = Buffer.alloc(MAX_UPLOAD_BYTES + 100, 0x20)
		pdf.write("%PDF-1.7\n")
		const key = "invoices/company-a/42/service-invoice.pdf"
		await storage.put(pdf, key, "application/pdf")
		expect((await storage.getFile(key, MAX_GENERATED_INVOICE_PDF_BYTES)).equals(pdf)).toBe(true)
		await expect(
			storage.put(pdf, "companies/a/supplier-invoices/invoice.pdf", "application/pdf")
		).rejects.toThrow("5 MB")
		await expect(
			storage.put(pdf, "invoices/company-a/0/service-invoice.pdf", "application/pdf")
		).rejects.toThrow("5 MB")
		await expect(storage.put(Buffer.concat([png(), pdf]), key, "image/png")).rejects.toThrow("5 MB")
		await expect(
			storage.put(Buffer.alloc(MAX_GENERATED_INVOICE_PDF_BYTES + 1), key, "application/pdf")
		).rejects.toThrow("20 MB")
		await expect(
			storage.put(Buffer.alloc(MAX_UPLOAD_BYTES + 1), key, "application/pdf")
		).rejects.toThrow("Use a PNG")
		const active = Buffer.from(pdf)
		active.write("/OpenAction", MAX_UPLOAD_BYTES + 1)
		await expect(storage.put(active, key, "application/pdf")).rejects.toThrow("Active PDF")
		await storage.copyFile(key, "invoices/company-a/43/service-invoice.pdf")
		expect((await storage.getFileMetadata("invoices/company-a/43/service-invoice.pdf")).size).toBe(
			pdf.length
		)
		await expect(storage.copyFile(key, "copy.pdf")).rejects.toThrow("5 MB")
	})

	it("rejects byte-limit bypasses and corrupt metadata before allocating content", async () => {
		const key = "bounded.png"
		await storage.put(png(), key, "image/png")
		await expect(storage.getFile(key, png().length - 1)).rejects.toThrow("permitted size")
		for (const limit of [NaN, Infinity, -1, 0.5])
			await expect(storage.getFile(key, limit)).rejects.toThrow("size limit")
		await appendFile(filename(root, key), "unexpected bytes")
		await expect(storage.getFile(key, 100)).rejects.toThrow("Invalid stored file metadata")
		await writeFile(
			filename(root, key),
			Buffer.concat([Buffer.from("QAFILE1\n"), Buffer.from([255, 255, 255, 255])])
		)
		await expect(storage.getFileMetadata(key)).rejects.toThrow("Invalid stored file metadata")
	})

	it("bounds metadata and listing requests", async () => {
		await expect(
			storage.put(png(), "a.png", "image/png", { huge: "a".repeat(8193) })
		).rejects.toThrow("metadata")
		for (const limit of [NaN, 0, -1, 1001, 0.5])
			await expect(storage.listFiles("", limit)).rejects.toThrow("listing limit")
	})

	it("refuses linked roots and ancestors without writing outside storage", async () => {
		const outside = path.join(temporary, "outside")
		await symlink(temporary, outside, directoryLinkType)
		await expect(
			new LocalStorage(path.join(outside, "escaped")).put(png(), "a.png", "image/png")
		).rejects.toThrow("symlinks")
		await storage.put(png(), "a.png", "image/png")
		await rename(root, path.join(temporary, "original-root"))
		await symlink(temporary, root, directoryLinkType)
		await expect(storage.put(png(), "b.png", "image/png")).rejects.toThrow("symlinks")
	})

	fileSymlinkIt("refuses linked stored files without reading their outside targets", async () => {
		const externalFile = path.join(temporary, "external-file")
		await writeFile(externalFile, "private outside content")
		await storage.put(png(), "a.png", "image/png")
		await unlink(filename(root, "a.png"))
		await symlink(externalFile, filename(root, "a.png"))
		await expect(storage.getFile("a.png", 100)).rejects.toThrow()
		await expect(storage.deleteFile("a.png")).rejects.toThrow("Invalid stored file")
		expect(await readFile(externalFile, "utf8")).toBe("private outside content")
	})

	fileSymlinkIt(
		"atomically replaces destination symlinks without touching their targets",
		async () => {
			await storage.put(png(), "first.png", "image/png")
			const external = path.join(temporary, "external")
			await writeFile(external, "keep")
			await symlink(external, filename(root, "destination.png"))
			await storage.copyFile("first.png", "destination.png")
			expect(await storage.getFile("destination.png", 100)).toEqual(png())
			expect(await readFile(external, "utf8")).toBe("keep")
		}
	)

	it("keeps content and metadata together during concurrent writes and copies", async () => {
		const key = "source.png"
		await storage.put(png("initial"), key, "image/png", { tag: "initial" })
		await Promise.all(
			Array.from({ length: 24 }, async (_, index) => {
				const tag = `version-${index}`
				await storage.put(png(tag), key, "image/png", { tag })
				await storage.copyFile(key, `copies/${index}.png`)
			})
		)
		for (const copy of await storage.listFiles("copies/", 100)) {
			const metadata = await storage.getFileMetadata(copy)
			expect(await storage.getFile(copy, 100)).toEqual(png(metadata.metadata!.tag))
		}
		const metadata = await storage.getFileMetadata(key)
		expect(await storage.getFile(key, 100)).toEqual(png(metadata.metadata!.tag))
		expect((await readdir(root)).some(name => name.startsWith(".upload-"))).toBe(false)
	})

	;(process.platform === "linux" ? it : it.skip)(
		"pins Linux writes to the original directory during a concurrent symlink swap",
		async () => {
			await storage.put(png("initial"), "initial.png", "image/png")
			const moved = path.join(temporary, "moved")
			const outside = path.join(temporary, "outside")
			await fsPromises.mkdir(outside)
			const external = filename(outside, "race.png")
			await writeFile(external, "keep outside")
			const actualRename = fsPromises.rename
			const replace = jest
				.spyOn(fsPromises, "rename")
				.mockImplementation(async (source, destination) => {
					expect(String(source)).toMatch(/^\/proc\/self\/fd\/\d+\//)
					expect(String(destination)).toMatch(/^\/proc\/self\/fd\/\d+\//)
					await actualRename(root, moved)
					await symlink(outside, root, "dir")
					return actualRename(source, destination)
				})
			try {
				await storage.put(png("race"), "race.png", "image/png")
			} finally {
				replace.mockRestore()
			}
			expect(await readFile(external, "utf8")).toBe("keep outside")
			expect(await new LocalStorage(moved).getFile("race.png", 100)).toEqual(png("race"))
		}
	)
})
