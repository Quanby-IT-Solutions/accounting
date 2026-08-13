import {
	BadRequestException,
	Controller,
	Delete,
	Get,
	Param,
	Post,
	Query,
	UploadedFile,
	UploadedFiles,
	UseInterceptors,
} from "@nestjs/common"
import { FileInterceptor, FilesInterceptor } from "@nestjs/platform-express"

import { S3Service } from "../s3/s3.service"

const allowedFolders = new Set([
	"profile",
	"signatures",
	"receipt-template-logos",
	"supplier-invoices",
])
const allowedFolderLabel = Array.from(allowedFolders).join(", ")

@Controller({ path: "upload", version: "1" })
export class UploadController {
	constructor(private readonly s3Service: S3Service) {}

	private resolveFolder(folder?: string): string {
		if (!folder) return "profile"
		if (!allowedFolders.has(folder)) {
			throw new BadRequestException(`Invalid folder. Allowed values: ${allowedFolderLabel}`)
		}
		return folder
	}

	/**
	 * Upload single file
	 */
	@Post("single")
	@UseInterceptors(FileInterceptor("file"))
	async uploadSingle(@UploadedFile() file: Express.Multer.File, @Query("folder") folder?: string) {
		if (!file) {
			throw new BadRequestException("No file provided")
		}

		return this.s3Service.uploadFile(file, this.resolveFolder(folder))
	}

	/**
	 * Upload multiple files
	 */
	@Post("multiple")
	@UseInterceptors(FilesInterceptor("files", 10)) // Max 10 files
	async uploadMultiple(
		@UploadedFiles() files: Express.Multer.File[],
		@Query("folder") folder?: string
	) {
		if (!files || files.length === 0) {
			throw new BadRequestException("No files provided")
		}

		const resolvedFolder = this.resolveFolder(folder)
		const results = await Promise.all(
			files.map(file => this.s3Service.uploadFile(file, resolvedFolder))
		)

		return results
	}

	/**
	 * Get presigned upload URL (for client-side direct upload)
	 */
	@Get("presigned-upload-url")
	async getPresignedUploadUrl(
		@Query("filename") filename: string,
		@Query("contentType") contentType: string,
		@Query("folder") folder?: string
	) {
		if (!filename) {
			throw new BadRequestException("Filename is required")
		}

		const key = `${this.resolveFolder(folder)}/${Date.now()}-${filename}`
		const url = await this.s3Service.getPresignedUploadUrl(key, {
			contentType,
			expiresIn: 3600, // 1 hour
		})

		return { url, key }
	}

	/**
	 * Get presigned download URL
	 */
	@Get("presigned-download-url/:key")
	async getPresignedDownloadUrl(@Param("key") key: string) {
		const url = await this.s3Service.getPresignedDownloadUrl(key, 3600)
		return { url }
	}

	@Get("presigned-download-url")
	async getPresignedDownloadUrlByQuery(@Query("key") key?: string) {
		if (!key) throw new BadRequestException("File key is required")
		const url = await this.s3Service.getPresignedDownloadUrl(key, 3600)
		return { url }
	}

	/**
	 * Delete file
	 */
	@Delete(":key")
	async deleteFile(@Param("key") key: string) {
		await this.s3Service.deleteFile(key)
		return { message: "File deleted successfully" }
	}

	/**
	 * List files
	 */
	@Get("list")
	async listFiles(@Query("prefix") prefix: string = "profile/") {
		const files = await this.s3Service.listFiles(prefix)
		return { files }
	}
}
