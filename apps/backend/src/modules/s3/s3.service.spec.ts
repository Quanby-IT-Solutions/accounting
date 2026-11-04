import { Logger } from "@nestjs/common"
import { ConfigService } from "@nestjs/config"
import { mkdtemp, realpath, rm } from "node:fs/promises"
import { tmpdir } from "node:os"
import path from "node:path"
import { Readable } from "node:stream"
import { S3Client } from "@aws-sdk/client-s3"
import { getSignedUrl } from "@aws-sdk/s3-request-presigner"

import { S3Service } from "./s3.service"

jest.mock("@aws-sdk/client-s3", () => ({
	...jest.requireActual("@aws-sdk/client-s3"),
	S3Client: jest.fn(),
}))
jest.mock("@aws-sdk/s3-request-presigner", () => ({ getSignedUrl: jest.fn() }))

const png = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10, 1])
const file = {
	buffer: png,
	size: png.length,
	mimetype: "image/png",
	originalname: "original.png",
} as Express.Multer.File
const config = (values: Record<string, string>) =>
	({ get: jest.fn((key: string) => values[key]) }) as unknown as ConfigService

describe("S3Service storage facade", () => {
	let temporary: string
	const send = jest.fn()
	beforeEach(async () => {
		temporary = await mkdtemp(path.join(await realpath(tmpdir()), "accounting-storage-facade-"))
		jest.clearAllMocks()
		;(S3Client as jest.Mock).mockImplementation(() => ({ send }))
		;(getSignedUrl as jest.Mock).mockResolvedValue("https://signed.example/download")
		jest.spyOn(Logger.prototype, "log").mockImplementation(() => undefined)
		jest.spyOn(Logger.prototype, "error").mockImplementation(() => undefined)
	})
	afterEach(async () => {
		jest.restoreAllMocks()
		await rm(temporary, { recursive: true, force: true })
	})

	it("operates locally without reading AWS settings or constructing AWS clients", async () => {
		const settings = config({ DEPLOYMENT_MODE: "onpremise", LOCAL_STORAGE_PATH: temporary })
		const local = new S3Service(settings)
		const upload = await local.uploadFile(file, "companies/a/profile")
		expect(upload).toMatchObject({ bucket: "local", size: png.length })
		expect(upload.key).toMatch(/^companies\/a\/profile\/[a-f0-9-]{36}\.png$/)
		expect(upload.url).toBe(`/upload/file?key=${encodeURIComponent(upload.key)}`)
		expect(await local.getPresignedDownloadUrl(upload.key, 60)).toBe(upload.url)
		expect(await local.getFile(upload.key)).toEqual(png)
		await local.uploadBuffer(
			Buffer.from("%PDF-1.7\n"),
			"invoices/a/1/service-invoice.pdf",
			"application/pdf"
		)
		await local.copyFile(upload.key, "companies/a/profile/copy.png")
		expect(await local.fileExists("companies/a/profile/copy.png")).toBe(true)
		expect((await local.getFileMetadata(upload.key)).metadata?.originalName).toBe("original.png")
		expect(await local.listFiles("companies/a/profile/")).toHaveLength(2)
		await local.deleteFiles([upload.key, "companies/a/profile/copy.png"])
		expect(await local.listFiles("companies/a/profile/")).toEqual([])
		expect((settings.get as jest.Mock).mock.calls.map(([key]) => key)).toEqual([
			"DEPLOYMENT_MODE",
			"FILE_STORAGE_MODE",
			"LOCAL_STORAGE_PATH",
		])
		expect(S3Client).not.toHaveBeenCalled()
		expect(getSignedUrl).not.toHaveBeenCalled()
	})

	it("returns an authenticated relative local URL and refuses direct PUT URLs", async () => {
		const local = new S3Service(
			config({ DEPLOYMENT_MODE: "onpremise", LOCAL_STORAGE_PATH: temporary })
		)
		expect((await local.uploadFile(file)).key).not.toMatch(/^\//)
		expect(await local.getPresignedDownloadUrl("supplier-invoices/original invoice.pdf")).toBe(
			"/upload/file?key=supplier-invoices%2Foriginal%20invoice.pdf"
		)
		await expect(local.getPresignedDownloadUrl("../etc/passwd")).rejects.toThrow(
			"Invalid storage key"
		)
		await expect(local.getPresignedUploadUrl("a.png")).rejects.toThrow(
			"authenticated upload endpoint"
		)
		expect(getSignedUrl).not.toHaveBeenCalled()
	})

	it("defaults to cloud and lazily constructs the original configured S3 client", async () => {
		const cloud = new S3Service(
			config({
				AWS_REGION: "test-region",
				AWS_ACCESS_KEY_ID: "test-key",
				AWS_SECRET_ACCESS_KEY: "test-secret",
				AWS_S3_BUCKET_NAME: "test-bucket",
				AWS_ENDPOINT: "https://s3.example",
			})
		)
		expect(S3Client).not.toHaveBeenCalled()
		send.mockResolvedValue({})
		const result = await cloud.uploadFile(file, "companies/a/profile")
		expect(S3Client).toHaveBeenCalledTimes(1)
		expect(S3Client).toHaveBeenCalledWith({
			region: "test-region",
			credentials: { accessKeyId: "test-key", secretAccessKey: "test-secret" },
			endpoint: "https://s3.example",
		})
		expect(send.mock.calls[0][0].input).toMatchObject({
			Bucket: "test-bucket",
			Key: result.key,
			Body: png,
			ContentType: "image/png",
			ContentDisposition: "inline",
			CacheControl: "private, no-store",
			Metadata: { originalName: "original.png" },
		})
		expect(result.url).toBe(`https://test-bucket.s3.amazonaws.com/${result.key}`)
		await cloud.uploadBuffer(png, "a.png", "image/png", { custom: "yes" })
		expect(send.mock.calls[1][0].input).toEqual({
			Bucket: "test-bucket",
			Key: "a.png",
			Body: png,
			ContentType: "image/png",
			Metadata: { custom: "yes" },
		})
		expect(S3Client).toHaveBeenCalledTimes(1)
	})

	it("preserves cloud signing, metadata, list, copy and deletion commands", async () => {
		const cloud = new S3Service(
			config({
				DEPLOYMENT_MODE: "cloud",
				AWS_REGION: "test-region",
				AWS_ACCESS_KEY_ID: "test-key",
				AWS_SECRET_ACCESS_KEY: "test-secret",
				S3_BUCKET_NAME: "legacy-bucket",
			})
		)
		expect(await cloud.getPresignedDownloadUrl("a.pdf", 60)).toBe("https://signed.example/download")
		expect((getSignedUrl as jest.Mock).mock.calls[0][1].input).toEqual({
			Bucket: "legacy-bucket",
			Key: "a.pdf",
			ResponseCacheControl: "private, no-store",
			ResponseContentDisposition: "attachment",
		})
		expect((getSignedUrl as jest.Mock).mock.calls[0][2]).toEqual({ expiresIn: 60 })
		await cloud.getPresignedUploadUrl("a.png", {
			contentType: "image/png",
			metadata: { tag: "a" },
			expiresIn: 120,
		})
		expect((getSignedUrl as jest.Mock).mock.calls[1][1].input).toEqual({
			Bucket: "legacy-bucket",
			Key: "a.png",
			ContentType: "image/png",
			Metadata: { tag: "a" },
		})
		send.mockResolvedValueOnce({ Contents: [{ Key: "a.png" }, {}] })
		expect(await cloud.listFiles("a", 100)).toEqual(["a.png"])
		expect(send.mock.calls[0][0].input).toEqual({
			Bucket: "legacy-bucket",
			Prefix: "a",
			MaxKeys: 100,
		})
		const lastModified = new Date()
		send.mockResolvedValueOnce({
			ContentLength: 9,
			ContentType: "image/png",
			LastModified: lastModified,
			Metadata: { tag: "a" },
		})
		expect(await cloud.getFileMetadata("a.png")).toEqual({
			size: 9,
			contentType: "image/png",
			lastModified,
			metadata: { tag: "a" },
		})
		send.mockResolvedValueOnce({})
		expect(await cloud.fileExists("a.png")).toBe(true)
		send.mockRejectedValueOnce(Object.assign(new Error("missing"), { name: "NotFound" }))
		expect(await cloud.fileExists("missing.png")).toBe(false)
		send.mockResolvedValue({})
		await cloud.copyFile("a.png", "copy.png")
		expect(send.mock.calls[4][0].input).toEqual({
			Bucket: "legacy-bucket",
			CopySource: "legacy-bucket/a.png",
			Key: "copy.png",
		})
		await cloud.deleteFile("copy.png")
		expect(send.mock.calls[5][0].input).toEqual({ Bucket: "legacy-bucket", Key: "copy.png" })
	})

	it("enforces cloud advertised and streamed response byte bounds", async () => {
		const cloud = new S3Service(
			config({
				AWS_REGION: "test-region",
				AWS_ACCESS_KEY_ID: "test-key",
				AWS_SECRET_ACCESS_KEY: "test-secret",
				AWS_S3_BUCKET_NAME: "test-bucket",
			})
		)
		send.mockResolvedValueOnce({ Body: Readable.from([png]), ContentLength: png.length })
		expect(await cloud.getFile("a.png", png.length)).toEqual(png)
		const oversized = Readable.from([png])
		send.mockResolvedValueOnce({ Body: oversized, ContentLength: 100 })
		await expect(cloud.getFile("a.png", 10)).rejects.toThrow("permitted size")
		expect(oversized.destroyed).toBe(true)
		send.mockResolvedValueOnce({ Body: Readable.from([png, png]), ContentLength: 1 })
		await expect(cloud.getFile("a.png", png.length)).rejects.toThrow("permitted size")
		await expect(cloud.getFile("a.png", NaN)).rejects.toThrow("size limit")
	})

	it("keeps deployment mode separate from an explicit file storage choice", async () => {
		const local = new S3Service(
			config({
				DEPLOYMENT_MODE: "cloud",
				FILE_STORAGE_MODE: "local",
				LOCAL_STORAGE_PATH: temporary,
			})
		)
		expect((await local.uploadFile(file, "companies/a/profile")).bucket).toBe("local")
		expect(S3Client).not.toHaveBeenCalled()
		const cloud = new S3Service(
			config({
				DEPLOYMENT_MODE: "onpremise",
				FILE_STORAGE_MODE: "cloud",
				AWS_REGION: "region",
				AWS_ACCESS_KEY_ID: "key",
				AWS_SECRET_ACCESS_KEY: "secret",
				S3_BUCKET_NAME: "bucket",
			})
		)
		expect(await cloud.getPresignedDownloadUrl("a.pdf")).toBe("https://signed.example/download")
		expect(S3Client).toHaveBeenCalledTimes(1)
	})

	it("routes all mirror operations through stable authenticated logical keys", async () => {
		const storage = new S3Service(config({ FILE_STORAGE_MODE: "mirror" }))
		const engine = {
			put: jest.fn(),
			getFile: jest.fn().mockResolvedValue(png),
			deleteFile: jest.fn(),
			listFiles: jest.fn().mockResolvedValue(["a.png"]),
			fileExists: jest.fn().mockResolvedValue(true),
			copyFile: jest.fn(),
			getFileMetadata: jest.fn().mockResolvedValue({ size: png.length, contentType: "image/png" }),
			repairBatch: jest.fn(),
		}
		Object.defineProperty(storage, "mirrorStorage", { value: Promise.resolve(engine) })
		const uploaded = await storage.uploadFile(file, "companies/a/profile")
		expect(uploaded).toMatchObject({
			bucket: "mirror",
			size: png.length,
			url: `/upload/file?key=${encodeURIComponent(uploaded.key)}`,
		})
		expect(engine.put).toHaveBeenCalledWith(
			png,
			uploaded.key,
			"image/png",
			expect.objectContaining({ originalName: "original.png" })
		)
		await storage.uploadBuffer(png, "a.png", "image/png")
		expect(await storage.getFile("a.png", 100)).toEqual(png)
		expect(await storage.getPresignedDownloadUrl("a.png")).toBe("/upload/file?key=a.png")
		await expect(storage.getPresignedUploadUrl("a.png")).rejects.toThrow(
			"authenticated upload endpoint"
		)
		expect(await storage.listFiles("a", 100)).toEqual(["a.png"])
		expect(await storage.fileExists("a.png")).toBe(true)
		await storage.copyFile("a.png", "b.png")
		await storage.deleteFiles(["a.png", "b.png"])
		expect(engine.deleteFile.mock.calls).toEqual([["a.png"], ["b.png"]])
		expect(await storage.getFileMetadata("a.png")).toMatchObject({ size: png.length })
		expect(getSignedUrl).not.toHaveBeenCalled()
		expect(S3Client).not.toHaveBeenCalled()
	})

	it("keeps per-node mirror repair active when business schedules are disabled and stops on shutdown", async () => {
		const originalJobSetting = process.env.BACKGROUND_JOBS_ENABLED
		process.env.BACKGROUND_JOBS_ENABLED = "false"
		jest.useFakeTimers()
		try {
			const storage = new S3Service(
				config({ FILE_STORAGE_MODE: "mirror", MIRROR_STORAGE_RETRY_INTERVAL_MS: "1000" })
			)
			const repairBatch = jest.fn().mockResolvedValue(undefined)
			Object.defineProperty(storage, "mirrorStorage", { value: Promise.resolve({ repairBatch }) })
			await storage.onModuleInit()
			await Promise.resolve()
			expect(repairBatch).toHaveBeenCalledTimes(1)
			await jest.advanceTimersByTimeAsync(1000)
			expect(repairBatch).toHaveBeenCalledTimes(2)
			storage.onModuleDestroy()
			await jest.advanceTimersByTimeAsync(1000)
			expect(repairBatch).toHaveBeenCalledTimes(2)
		} finally {
			jest.useRealTimers()
			if (originalJobSetting === undefined) delete process.env.BACKGROUND_JOBS_ENABLED
			else process.env.BACKGROUND_JOBS_ENABLED = originalJobSetting
		}
	})
	it("forwards document cancellation to S3 and stops a stalled download body", async () => {
		const cloud = new S3Service(
			config({
				AWS_REGION: "test",
				AWS_ACCESS_KEY_ID: "key",
				AWS_SECRET_ACCESS_KEY: "secret",
				S3_BUCKET_NAME: "bucket",
			})
		)
		const controller = new AbortController()
		send.mockResolvedValueOnce({})
		await cloud.uploadBuffer(
			Buffer.from("%PDF-1.7"),
			"documents/company/1/invoice/document.pdf",
			"application/pdf",
			undefined,
			controller.signal
		)
		expect(send.mock.calls[0][1]).toEqual({ abortSignal: controller.signal })
		const body = new Readable({ read() {} })
		send.mockResolvedValueOnce({ Body: body, ContentLength: 10 })
		const pending = cloud.getFile(
			"documents/company/1/invoice/document.pdf",
			100,
			controller.signal
		)
		await Promise.resolve()
		controller.abort()
		await expect(pending).rejects.toThrow("aborted")
		expect(body.destroyed).toBe(true)
	})
})
