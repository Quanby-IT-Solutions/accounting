import { Injectable, Logger, type OnModuleDestroy, type OnModuleInit } from "@nestjs/common"
import { ConfigService } from "@nestjs/config"
import { randomUUID } from "node:crypto"
import { Readable } from "stream"
import {
	CopyObjectCommand,
	DeleteObjectCommand,
	GetObjectCommand,
	HeadObjectCommand,
	ListObjectsV2Command,
	PutObjectCommand,
	S3Client,
} from "@aws-sdk/client-s3"
import { getSignedUrl } from "@aws-sdk/s3-request-presigner"

import { cloudDestinationFingerprint } from "../storage-mirror/cloud-destination"
import { detectUploadType } from "../upload/upload-policy"
import { assertLocalStorageKey, assertReadLimit, LocalStorage } from "./local-storage"
import { MirrorStorage } from "./mirror-storage"
import { S3GenerationProvider } from "./s3-generation-provider"

export interface UploadResult {
	key: string
	url: string
	bucket: string
	size?: number
}

export interface PresignedUrlOptions {
	expiresIn?: number // seconds, default: 3600 (1 hour)
	contentType?: string
	metadata?: Record<string, string>
}

@Injectable()
export class S3Service implements OnModuleInit, OnModuleDestroy {
	private readonly logger = new Logger(S3Service.name)
	private cloudClient?: S3Client
	private cloudBucket?: string
	private readonly localStorage?: LocalStorage
	private readonly fileStorageMode: "cloud" | "local" | "mirror"
	private mirrorStorage?: Promise<MirrorStorage>
	private repairTimer?: ReturnType<typeof setInterval>

	constructor(private readonly configService: ConfigService) {
		const mode = this.configService.get<string>("DEPLOYMENT_MODE") || "cloud"
		if (mode !== "cloud" && mode !== "onpremise")
			throw new Error("DEPLOYMENT_MODE must be cloud or onpremise")
		const storageMode =
			this.configService.get<string>("FILE_STORAGE_MODE") ||
			(mode === "onpremise" ? "local" : "cloud")
		if (!["cloud", "local", "mirror"].includes(storageMode))
			throw new Error("FILE_STORAGE_MODE must be cloud, local or mirror")
		this.fileStorageMode = storageMode as "cloud" | "local" | "mirror"
		if (this.fileStorageMode === "local")
			this.localStorage = new LocalStorage(
				this.configService.get<string>("LOCAL_STORAGE_PATH") || "/data/files"
			)
	}

	private getMirror(): Promise<MirrorStorage> {
		this.mirrorStorage ??= (async () => {
			const [{ createStorageMirrorManifest }, { createLocalMirrorProvider }] = await Promise.all([
				import("../storage-mirror/mirror-manifest"),
				import("../storage-local/local-mirror-provider"),
			])
			return new MirrorStorage(
				createStorageMirrorManifest(),
				{
					local: await createLocalMirrorProvider(this.configService),
					cloud: new S3GenerationProvider(() => ({
						client: this.s3Client,
						bucket: this.bucketName,
					})),
				},
				{
					cloudDestinationFingerprint: () =>
						cloudDestinationFingerprint({
							region: this.configService.get<string>("AWS_REGION"),
							endpoint: this.configService.get<string>("AWS_ENDPOINT"),
							bucket:
								this.configService.get<string>("AWS_S3_BUCKET_NAME") ||
								this.configService.get<string>("S3_BUCKET_NAME"),
						}),
					timeoutMs: Number(this.configService.get<string>("MIRROR_STORAGE_TIMEOUT_MS") || "5000"),
					warn: message => this.logger.warn(message),
				}
			)
		})().catch(error => {
			this.mirrorStorage = undefined
			throw error
		})
		return this.mirrorStorage
	}

	async onModuleInit() {
		if (this.fileStorageMode !== "mirror") return
		const interval = Number(
			this.configService.get<string>("MIRROR_STORAGE_RETRY_INTERVAL_MS") || "15000"
		)
		if (!Number.isInteger(interval) || interval < 1000 || interval > 3_600_000)
			throw new Error("Invalid storage repair interval")
		const repair = async () => {
			try {
				await (await this.getMirror()).repairBatch(10)
			} catch {
				this.logger.warn("File storage repair is unavailable; retry will continue")
			}
		}
		this.repairTimer = setInterval(() => {
			void repair()
		}, interval)
		this.repairTimer.unref()
		void repair()
	}

	onModuleDestroy() {
		if (this.repairTimer) clearInterval(this.repairTimer)
	}

	/** Local deployments never construct a client or request AWS configuration. */
	private initializeCloud() {
		if (this.cloudClient) return
		const region = this.configService.get<string>("AWS_REGION")
		const endpoint = this.configService.get<string>("AWS_ENDPOINT")
		const accessKeyId = this.configService.get<string>("AWS_ACCESS_KEY_ID")
		const secretAccessKey = this.configService.get<string>("AWS_SECRET_ACCESS_KEY")
		const bucketName =
			this.configService.get<string>("AWS_S3_BUCKET_NAME") ||
			this.configService.get<string>("S3_BUCKET_NAME")

		if (!region || !accessKeyId || !secretAccessKey || !bucketName) {
			throw new Error(
				"AWS S3 configuration is missing. Please check AWS_ACCESS_KEY_ID, AWS_SECRET_ACCESS_KEY, AWS_REGION, and S3_BUCKET_NAME/AWS_S3_BUCKET_NAME."
			)
		}

		this.cloudClient = new S3Client({
			region,
			...(this.fileStorageMode === "mirror" ? { maxAttempts: 1 } : {}),
			credentials: {
				accessKeyId,
				secretAccessKey,
			},
			...(endpoint && { endpoint }), // For local development
		})

		this.cloudBucket = bucketName
	}

	private get s3Client(): S3Client {
		this.initializeCloud()
		return this.cloudClient!
	}

	private get bucketName(): string {
		this.initializeCloud()
		return this.cloudBucket!
	}

	private localDownloadUrl(key: string) {
		assertLocalStorageKey(key)
		return `/upload/file?key=${encodeURIComponent(key)}`
	}

	private async uploadLocalBuffer(
		buffer: Buffer,
		key: string,
		contentType: string,
		metadata?: Record<string, string>
	): Promise<UploadResult> {
		await this.localStorage!.put(buffer, key, contentType, metadata)
		return { key, url: this.localDownloadUrl(key), bucket: "local", size: buffer.length }
	}

	private async uploadMirrorBuffer(
		buffer: Buffer,
		key: string,
		contentType: string,
		metadata?: Record<string, string>
	): Promise<UploadResult> {
		await (await this.getMirror()).put(buffer, key, contentType, metadata)
		return { key, url: this.localDownloadUrl(key), bucket: "mirror", size: buffer.length }
	}

	/**
	 * Upload a file to S3
	 */
	async uploadFile(file: Express.Multer.File, folder: string = ""): Promise<UploadResult> {
		try {
			const extension = detectUploadType(file.buffer)?.extension
			if (!extension) throw new Error("Unsupported upload content")
			if (this.fileStorageMode === "mirror") {
				if (file.size !== file.buffer.length) throw new Error("Invalid upload size")
				if (folder) assertLocalStorageKey(folder)
				return this.uploadMirrorBuffer(
					file.buffer,
					`${folder ? `${folder}/` : ""}${randomUUID()}.${extension}`,
					file.mimetype,
					{ originalName: file.originalname, uploadedAt: new Date().toISOString() }
				)
			}
			if (this.localStorage) {
				if (file.size !== file.buffer.length) throw new Error("Invalid upload size")
				if (folder) assertLocalStorageKey(folder)
				return this.uploadLocalBuffer(
					file.buffer,
					`${folder ? `${folder}/` : ""}${randomUUID()}.${extension}`,
					file.mimetype,
					{ originalName: file.originalname, uploadedAt: new Date().toISOString() }
				)
			}
			const key = `${folder}/${randomUUID()}.${extension}`

			const command = new PutObjectCommand({
				Bucket: this.bucketName,
				Key: key,
				Body: file.buffer,
				ContentType: file.mimetype,
				ContentDisposition: ["application/pdf", "image/tiff"].includes(file.mimetype)
					? "attachment"
					: "inline",
				CacheControl: "private, no-store",
				Metadata: {
					originalName: file.originalname,
					uploadedAt: new Date().toISOString(),
				},
			})

			await this.s3Client.send(command)

			this.logger.log(`File uploaded successfully: ${key}`)

			return {
				key,
				url: `https://${this.bucketName}.s3.amazonaws.com/${key}`,
				bucket: this.bucketName,
				size: file.size,
			}
		} catch (error) {
			const message = error instanceof Error ? error.message : "Unknown error"
			this.logger.error(`Failed to upload file: ${message}`)
			throw error
		}
	}

	/**
	 * Upload buffer to S3
	 */
	async uploadBuffer(
		buffer: Buffer,
		key: string,
		contentType: string,
		metadata?: Record<string, string>,
		signal?: AbortSignal
	): Promise<UploadResult> {
		try {
			signal?.throwIfAborted()
			if (this.fileStorageMode === "mirror")
				return this.uploadMirrorBuffer(buffer, key, contentType, metadata)
			if (this.localStorage) return this.uploadLocalBuffer(buffer, key, contentType, metadata)
			const command = new PutObjectCommand({
				Bucket: this.bucketName,
				Key: key,
				Body: buffer,
				ContentType: contentType,
				Metadata: metadata,
			})

			await (signal
				? this.s3Client.send(command, { abortSignal: signal })
				: this.s3Client.send(command))

			this.logger.log(`Buffer uploaded successfully: ${key}`)

			return {
				key,
				url: `https://${this.bucketName}.s3.amazonaws.com/${key}`,
				bucket: this.bucketName,
				size: buffer.length,
			}
		} catch (error) {
			const message = error instanceof Error ? error.message : "Unknown error"
			this.logger.error(`Failed to upload buffer: ${message}`)
			throw error
		}
	}

	/**
	 * Get a file from S3
	 */
	async getFile(
		key: string,
		maxBytes: number = 10 * 1024 * 1024,
		signal?: AbortSignal
	): Promise<Buffer> {
		try {
			signal?.throwIfAborted()
			assertReadLimit(maxBytes)
			if (this.fileStorageMode === "mirror") return (await this.getMirror()).getFile(key, maxBytes)
			if (this.localStorage) return this.localStorage.getFile(key, maxBytes)
			const command = new GetObjectCommand({
				Bucket: this.bucketName,
				Key: key,
			})

			const response = await (signal
				? this.s3Client.send(command, { abortSignal: signal })
				: this.s3Client.send(command))
			const stream = response.Body as Readable
			if ((response.ContentLength ?? 0) > maxBytes) {
				stream.destroy()
				throw new Error("Stored file exceeds the permitted size")
			}

			return new Promise((resolve, reject) => {
				stream.on("error", reject)
				const abort = () => stream.destroy(new Error("Stored file request aborted"))
				signal?.addEventListener("abort", abort, { once: true })
				stream.once("close", () => signal?.removeEventListener("abort", abort))
				if (signal?.aborted) {
					abort()
					return
				}
				const chunks: Buffer[] = []
				let total = 0
				stream.on("data", chunk => {
					total += chunk.length
					if (total > maxBytes) {
						stream.destroy(new Error("Stored file exceeds the permitted size"))
						return
					}
					chunks.push(chunk)
				})
				stream.on("end", () => resolve(Buffer.concat(chunks)))
			})
		} catch (error) {
			const message = error instanceof Error ? error.message : "Unknown error"
			this.logger.error(`Failed to get file: ${message}`)
			throw error
		}
	}

	/**
	 * Get a presigned URL for uploading
	 */
	async getPresignedUploadUrl(key: string, options: PresignedUrlOptions = {}): Promise<string> {
		try {
			if (this.localStorage || this.fileStorageMode === "mirror")
				throw new Error(
					"Direct uploads are unavailable for local storage. Use the authenticated upload endpoint"
				)
			const command = new PutObjectCommand({
				Bucket: this.bucketName,
				Key: key,
				ContentType: options.contentType,
				Metadata: options.metadata,
			})

			const url = await getSignedUrl(this.s3Client, command, {
				expiresIn: options.expiresIn || 3600,
			})

			this.logger.log(`Generated presigned upload URL for: ${key}`)
			return url
		} catch (error) {
			const message = error instanceof Error ? error.message : "Unknown error"
			this.logger.error(`Failed to generate presigned upload URL: ${message}`)
			throw error
		}
	}

	/**
	 * Get a presigned URL for downloading
	 */
	async getPresignedDownloadUrl(key: string, expiresIn: number = 3600): Promise<string> {
		try {
			if (this.localStorage || this.fileStorageMode === "mirror") return this.localDownloadUrl(key)
			const command = new GetObjectCommand({
				Bucket: this.bucketName,
				Key: key,
				ResponseCacheControl: "private, no-store",
				ResponseContentDisposition: /\.(png|jpe?g|webp)$/i.test(key) ? "inline" : "attachment",
			})

			const url = await getSignedUrl(this.s3Client, command, { expiresIn })

			this.logger.log(`Generated presigned download URL for: ${key}`)
			return url
		} catch (error) {
			const message = error instanceof Error ? error.message : "Unknown error"
			this.logger.error(`Failed to generate presigned download URL: ${message}`)
			throw error
		}
	}

	/**
	 * Delete a file from S3
	 */
	async deleteFile(key: string): Promise<void> {
		try {
			if (this.fileStorageMode === "mirror") return (await this.getMirror()).deleteFile(key)
			if (this.localStorage) return this.localStorage.deleteFile(key)
			const command = new DeleteObjectCommand({
				Bucket: this.bucketName,
				Key: key,
			})

			await this.s3Client.send(command)
			this.logger.log(`File deleted successfully: ${key}`)
		} catch (error) {
			const message = error instanceof Error ? error.message : "Unknown error"
			this.logger.error(`Failed to delete file: ${message}`)
			throw error
		}
	}

	/**
	 * Delete multiple files from S3
	 */
	async deleteFiles(keys: string[]): Promise<void> {
		try {
			if (this.localStorage || this.fileStorageMode === "mirror") {
				for (const key of keys) await this.deleteFile(key)
				return
			}
			await Promise.all(keys.map(key => this.deleteFile(key)))
			this.logger.log(`Deleted ${keys.length} files successfully`)
		} catch (error) {
			const message = error instanceof Error ? error.message : "Unknown error"
			this.logger.error(`Failed to delete files: ${message}`)
			throw error
		}
	}

	/**
	 * List files in a folder
	 */
	async listFiles(prefix: string = "", maxKeys: number = 1000): Promise<string[]> {
		try {
			if (this.fileStorageMode === "mirror")
				return (await this.getMirror()).listFiles(prefix, maxKeys)
			if (this.localStorage) return this.localStorage.listFiles(prefix, maxKeys)
			const command = new ListObjectsV2Command({
				Bucket: this.bucketName,
				Prefix: prefix,
				MaxKeys: maxKeys,
			})

			const response = await this.s3Client.send(command)
			return (
				response.Contents?.map(item => item.Key).filter(
					(key): key is string => key !== undefined
				) || []
			)
		} catch (error) {
			const message = error instanceof Error ? error.message : "Unknown error"
			this.logger.error(`Failed to list files: ${message}`)
			throw error
		}
	}

	/**
	 * Check if file exists
	 */
	async fileExists(key: string): Promise<boolean> {
		try {
			if (this.fileStorageMode === "mirror") return (await this.getMirror()).fileExists(key)
			if (this.localStorage) return this.localStorage.fileExists(key)
			const command = new HeadObjectCommand({
				Bucket: this.bucketName,
				Key: key,
			})

			await this.s3Client.send(command)
			return true
		} catch (error) {
			if (error instanceof Error && error.name === "NotFound") {
				return false
			}
			throw error
		}
	}

	/**
	 * Copy file within bucket
	 */
	async copyFile(sourceKey: string, destinationKey: string): Promise<void> {
		try {
			if (this.fileStorageMode === "mirror")
				return (await this.getMirror()).copyFile(sourceKey, destinationKey)
			if (this.localStorage) return this.localStorage.copyFile(sourceKey, destinationKey)
			const command = new CopyObjectCommand({
				Bucket: this.bucketName,
				CopySource: `${this.bucketName}/${sourceKey}`,
				Key: destinationKey,
			})

			await this.s3Client.send(command)
			this.logger.log(`File copied from ${sourceKey} to ${destinationKey}`)
		} catch (error) {
			const message = error instanceof Error ? error.message : "Unknown error"
			this.logger.error(`Failed to copy file: ${message}`)
			throw error
		}
	}

	/**
	 * Get file metadata
	 */
	async getFileMetadata(key: string): Promise<{
		size: number
		contentType: string
		lastModified: Date
		metadata?: Record<string, string>
	}> {
		try {
			if (this.fileStorageMode === "mirror") return (await this.getMirror()).getFileMetadata(key)
			if (this.localStorage) return this.localStorage.getFileMetadata(key)
			const command = new HeadObjectCommand({
				Bucket: this.bucketName,
				Key: key,
			})

			const response = await this.s3Client.send(command)

			if (!response.ContentLength || !response.ContentType || !response.LastModified) {
				throw new Error("Failed to retrieve complete file metadata")
			}

			return {
				size: response.ContentLength,
				contentType: response.ContentType,
				lastModified: response.LastModified,
				metadata: response.Metadata,
			}
		} catch (error) {
			const message = error instanceof Error ? error.message : "Unknown error"
			this.logger.error(`Failed to get file metadata: ${message}`)
			throw error
		}
	}
}
