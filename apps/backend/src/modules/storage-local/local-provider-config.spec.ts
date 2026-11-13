import { chmod, mkdir, mkdtemp, realpath, rm, symlink, writeFile } from "node:fs/promises"
import { tmpdir } from "node:os"
import path from "node:path"

import { LocalGenerationProvider } from "../s3/mirror-provider"
import {
	checkReadableStorageReady,
	createConfiguredLocalProvider,
	readableStorageGroupId,
} from "./local-provider-config"
import { ReadableLocalProvider } from "./readable-local-provider"

describe("local storage format configuration", () => {
	let root: string
	const groupId = process.getgid!()
	const marker = {
		version: 1,
		format: "readable-v1",
		completedAt: "2026-11-13T00:00:00.000Z",
		fileCount: 0,
		sourceFingerprint: "0".repeat(64),
	}
	beforeEach(async () => {
		root = await realpath(await mkdtemp(path.join(tmpdir(), "qcas-readable-config-")))
		await chmod(root, 0o750)
		await mkdir(path.join(root, ".qcas"), { mode: 0o700 })
		await writeFile(path.join(root, ".qcas/migration-complete.json"), JSON.stringify(marker), {
			mode: 0o600,
		})
	})
	afterEach(async () => {
		jest.restoreAllMocks()
		await rm(root, { recursive: true, force: true })
	})
	const options = () => ({ root, format: "readable-v1", readableGroupId: String(groupId) })
	it("preserves the existing envelope provider unless readable format is explicitly configured", async () => {
		await rm(path.join(root, ".qcas"), { recursive: true })
		const configured = await createConfiguredLocalProvider({ root })
		expect(configured.provider).toBeInstanceOf(LocalGenerationProvider)
		expect(configured.readiness).toBeUndefined()
		await expect(createConfiguredLocalProvider({ root, format: "unknown" })).rejects.toThrow(
			"Unsupported local storage format"
		)
	})
	it("accepts only explicit Unix group IDs", () => {
		expect(readableStorageGroupId(String(groupId))).toBe(groupId)
		for (const value of ["", "-1", "1.5", "NaN", "1e3", " 20", "4294967295"])
			expect(() => readableStorageGroupId(value)).toThrow("Invalid readable storage group")
	})
	it("requires a completed migration before selecting the new directory", async () => {
		await expect(checkReadableStorageReady(root, groupId)).resolves.toBeUndefined()
		await expect(createConfiguredLocalProvider(options())).resolves.toHaveProperty("readiness")
		await rm(path.join(root, ".qcas/migration-complete.json"))
		await expect(createConfiguredLocalProvider(options())).rejects.toThrow()
	})
	it("rejects incomplete, malformed and oversized migration markers", async () => {
		const filename = path.join(root, ".qcas/migration-complete.json")
		for (const value of [
			{},
			{ ...marker, format: "qafile" },
			{ ...marker, fileCount: -1 },
			{ ...marker, completedAt: "invalid" },
			{ ...marker, sourceFingerprint: "private-invalid-value" },
		]) {
			await writeFile(filename, JSON.stringify(value))
			await expect(checkReadableStorageReady(root, groupId)).rejects.toThrow()
		}
		await writeFile(filename, "x".repeat(16_385))
		await expect(checkReadableStorageReady(root, groupId)).rejects.toThrow()
	})
	it("rejects unsafe permissions and symlink marker replacements", async () => {
		await chmod(root, 0o770)
		await expect(checkReadableStorageReady(root, groupId)).rejects.toThrow("unsafe permissions")
		await chmod(root, 0o750)
		const filename = path.join(root, ".qcas/migration-complete.json")
		await chmod(filename, 0o640)
		await expect(checkReadableStorageReady(root, groupId)).rejects.toThrow("marker is invalid")
		await rm(filename)
		await writeFile(path.join(root, "other.json"), JSON.stringify(marker), { mode: 0o600 })
		await symlink(path.join(root, "other.json"), filename)
		await expect(checkReadableStorageReady(root, groupId)).rejects.toThrow()
	})
	it("rechecks readiness before every operation and never writes into an unactivated directory", async () => {
		const put = jest.spyOn(ReadableLocalProvider.prototype, "put").mockResolvedValue()
		const get = jest
			.spyOn(ReadableLocalProvider.prototype, "get")
			.mockResolvedValue(Buffer.alloc(0))
		const remove = jest.spyOn(ReadableLocalProvider.prototype, "delete").mockResolvedValue()
		const configured = await createConfiguredLocalProvider(options())
		await rm(path.join(root, ".qcas/migration-complete.json"))
		const record = {
			key: "companies/company-a/profile/logo.png",
			generation: "11111111-1111-4111-8111-111111111111",
			size: 0,
			sha256: "0".repeat(64),
			contentType: "image/png",
		}
		const signal = AbortSignal.timeout(1000)
		await expect(configured.provider.put(record, Buffer.alloc(0), signal)).rejects.toThrow()
		await expect(configured.provider.get(record, 0, signal)).rejects.toThrow()
		await expect(configured.provider.delete(record, signal)).rejects.toThrow()
		await expect(configured.readiness!()).rejects.toThrow()
		expect(put).not.toHaveBeenCalled()
		expect(get).not.toHaveBeenCalled()
		expect(remove).not.toHaveBeenCalled()
	})
})
