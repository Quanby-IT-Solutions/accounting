import {
	BadRequestException,
	Controller,
	Delete,
	ForbiddenException,
	Get,
	GoneException,
	Header,
	NotFoundException,
	Param,
	Post,
	Query,
	StreamableFile,
	UploadedFile,
	UploadedFiles,
	UseGuards,
	UseInterceptors,
} from "@nestjs/common"
import { FileInterceptor, FilesInterceptor } from "@nestjs/platform-express"
import { Session, type UserSession } from "@thallesp/nestjs-better-auth"

import { requireCompanyActor, requireHomeActor } from "@/common/security/actor-policy"
import { assertActionPageAccess } from "@/common/security/page-access"

import { S3Service } from "../s3/s3.service"
import { StorageAccessService } from "./storage-access.service"
import { UploadAdmissionGuard } from "./upload-admission.guard"
import {
	companyStoragePrefix,
	detectUploadType,
	MAX_UPLOAD_BATCH_BYTES,
	MAX_UPLOAD_BYTES,
	maxStoredFileBytes,
	resolveUploadFolder,
	UploadBudget,
	validateUpload,
} from "./upload-policy"

const multipartOptions = {
	limits: {
		fileSize: MAX_UPLOAD_BYTES,
		files: 4,
		fields: 0,
		parts: 4,
		fieldNameSize: 64,
		headerPairs: 32,
	},
	fileFilter: (
		_request: unknown,
		file: Express.Multer.File,
		callback: (error: Error | null, acceptFile: boolean) => void
	) => {
		if (
			!["image/png", "image/jpeg", "image/webp", "image/tiff", "application/pdf"].includes(
				file.mimetype
			)
		)
			return callback(new BadRequestException("Unsupported file type"), false)
		callback(null, true)
	},
}

@Controller({ path: "upload", version: "1" })
export class UploadController {
	private readonly budget = new UploadBudget()
	constructor(
		private readonly s3Service: S3Service,
		private readonly access: StorageAccessService
	) {}

	private async uploadActor(userId: string, purpose: string) {
		const actor =
			purpose === "signatures" ? await requireHomeActor(userId) : await requireCompanyActor(userId)
		if (!actor.companyId)
			throw new ForbiddenException("A home company is required for personal signatures")
		return { ...actor, companyId: actor.companyId }
	}

	@Post("single")
	@UseGuards(UploadAdmissionGuard)
	@UseInterceptors(FileInterceptor("file", multipartOptions))
	async uploadSingle(
		@Session() session: UserSession,
		@UploadedFile() file: Express.Multer.File,
		@Query("folder") folder?: string
	) {
		const purpose = resolveUploadFolder(folder)
		const actor = await this.uploadActor(session.user.id, purpose)
		if (purpose === "payment-proofs")
			await assertActionPageAccess(
				actor,
				{ routes: ["/accounting/payments", "/accounting/accounts-payable"] },
				{}
			)
		validateUpload(file, purpose)
		this.budget.consume(actor.companyId, file.buffer.length)
		const storageFolder = purpose === "signatures" ? `users/${actor.id}/signatures` : purpose
		const result = await this.s3Service.uploadFile(
			file,
			`${companyStoragePrefix(actor.companyId)}${storageFolder}`
		)
		return { ...result, url: `/upload/file?key=${encodeURIComponent(result.key)}` }
	}

	@Post("multiple")
	@UseGuards(UploadAdmissionGuard)
	@UseInterceptors(FilesInterceptor("files", 4, multipartOptions))
	async uploadMultiple(
		@Session() session: UserSession,
		@UploadedFiles() files: Express.Multer.File[],
		@Query("folder") folder?: string
	) {
		const purpose = resolveUploadFolder(folder)
		const actor = await this.uploadActor(session.user.id, purpose)
		if (purpose === "payment-proofs")
			await assertActionPageAccess(
				actor,
				{ routes: ["/accounting/payments", "/accounting/accounts-payable"] },
				{}
			)
		if (!files?.length || files.length > 4)
			throw new BadRequestException("Provide between one and four files")
		for (const file of files) validateUpload(file, purpose)
		const bytes = files.reduce((sum, file) => sum + file.buffer.length, 0)
		if (bytes > MAX_UPLOAD_BATCH_BYTES) throw new BadRequestException("Upload batch is too large")
		this.budget.consume(actor.companyId, bytes)
		// Validate every file before writing the first object.
		const storageFolder = purpose === "signatures" ? `users/${actor.id}/signatures` : purpose
		return Promise.all(
			files.map(async file => {
				const result = await this.s3Service.uploadFile(
					file,
					`${companyStoragePrefix(actor.companyId)}${storageFolder}`
				)
				return { ...result, url: `/upload/file?key=${encodeURIComponent(result.key)}` }
			})
		)
	}

	@Get("presigned-upload-url")
	async getPresignedUploadUrl() {
		// Direct PUT bypasses byte budgets and magic-byte validation. Keep one
		// validated upload path rather than issuing unrestricted bearer URLs.
		throw new GoneException("Use the validated multipart upload endpoint")
	}

	@Get("presigned-download-url/:key")
	async getPresignedDownloadUrl(@Session() session: UserSession, @Param("key") key: string) {
		await this.access.authorize(key, session.user.id)
		return { url: await this.s3Service.getPresignedDownloadUrl(key, 60) }
	}

	@Get("content")
	@Header("Cache-Control", "private, no-store")
	@Header("X-Content-Type-Options", "nosniff")
	async downloadContent(@Session() session: UserSession, @Query("key") key?: string) {
		if (!key || key.length > 512) throw new BadRequestException("File key is required")
		await this.access.authorize(key, session.user.id)
		let bytes: Buffer
		try {
			bytes = await this.s3Service.getFile(key, maxStoredFileBytes(key))
		} catch (error) {
			const candidate = error as { code?: string; name?: string }
			if (candidate?.code === "ENOENT" || ["NotFound", "NoSuchKey"].includes(candidate?.name ?? ""))
				throw new NotFoundException("File not found")
			throw error
		}
		const type = detectUploadType(bytes)
		if (!type) throw new BadRequestException("Stored file type is not supported")
		return new StreamableFile(bytes, {
			type: type.mime,
			disposition:
				type.mime === "application/pdf"
					? 'attachment; filename="document.pdf"'
					: type.mime === "image/tiff"
						? 'attachment; filename="document.tif"'
						: "inline",
			length: bytes.length,
		})
	}

	@Get("presigned-download-url")
	async getPresignedDownloadUrlByQuery(
		@Session() session: UserSession,
		@Query("key") key?: string
	) {
		if (!key) throw new BadRequestException("File key is required")
		return this.getPresignedDownloadUrl(session, key)
	}

	@Delete(":key")
	async deleteFile(@Session() session: UserSession, @Param("key") key: string) {
		await this.access.authorize(key, session.user.id, "delete")
		await this.s3Service.deleteFile(key)
		return { message: "File deleted successfully" }
	}

	@Get("list")
	async listFiles(@Session() session: UserSession, @Query("prefix") prefix?: string) {
		if (prefix?.includes(`/users/${session.user.id}/signatures/`)) {
			const home = await this.uploadActor(session.user.id, "signatures")
			const personal = `${companyStoragePrefix(home.companyId)}users/${home.id}/signatures/`
			if (prefix !== personal) throw new ForbiddenException("File access denied")
			return { files: await this.s3Service.listFiles(personal, 100) }
		}
		const actor = await requireCompanyActor(session.user.id)
		const scope = companyStoragePrefix(actor.companyId)
		const resolved = prefix ?? `${scope}profile/`
		// Listing is deliberately purpose-scoped; neither an empty/global prefix
		// nor a caller's arbitrary company path is accepted.
		if (!resolved.startsWith(scope) || !resolved.endsWith("/"))
			throw new ForbiddenException("File access denied")
		const personal = `users/${actor.id}/signatures/`
		if (resolved === `${scope}${personal}`)
			return { files: await this.s3Service.listFiles(resolved, 100) }
		const purpose = resolveUploadFolder(resolved.slice(scope.length, -1))
		if (purpose === "payment-proofs")
			throw new ForbiddenException("Access payment proofs through their payment records.")
		if (purpose === "signatures")
			throw new ForbiddenException("Signatures are private to their owner")
		return { files: await this.s3Service.listFiles(`${scope}${purpose}/`, 100) }
	}
}
