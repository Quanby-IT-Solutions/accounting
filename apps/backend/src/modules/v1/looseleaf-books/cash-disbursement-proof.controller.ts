import {
	Controller,
	ForbiddenException,
	Get,
	Header,
	NotFoundException,
	Param,
	ParseIntPipe,
	ServiceUnavailableException,
	StreamableFile,
} from "@nestjs/common"
import { Session, type UserSession } from "@thallesp/nestjs-better-auth"

import { requireCompanyActor } from "@/common/security/actor-policy"
import { RequireAnyPage } from "@/common/security/require-any-page"
import { S3Service } from "@/modules/s3/s3.service"
import {
	assertCompanyStorageKey,
	detectUploadType,
	MAX_UPLOAD_BYTES,
	validateUpload,
} from "@/modules/upload/upload-policy"

import { LooseleafBooksService } from "./looseleaf-books.service"

@Controller({ path: "looseleaf-books/cash-disbursements/source-documents", version: "1" })
export class CashDisbursementProofController {
	constructor(
		private readonly books: LooseleafBooksService,
		private readonly storage: S3Service
	) {}

	@Get(":id/payment-proof")
	@RequireAnyPage("/accounting/cash-disbursements-journal")
	@Header("Cache-Control", "private, no-store")
	async metadata(@Session() session: UserSession, @Param("id", ParseIntPipe) id: number) {
		const file = await this.file(session, id)
		return {
			attachment: file
				? { fileName: file.fileName, contentType: file.contentType, size: file.bytes.length }
				: null,
		}
	}

	@Get(":id/payment-proof/content")
	@RequireAnyPage("/accounting/cash-disbursements-journal")
	@Header("Cache-Control", "private, no-store")
	@Header("X-Content-Type-Options", "nosniff")
	async content(@Session() session: UserSession, @Param("id", ParseIntPipe) id: number) {
		const file = await this.file(session, id)
		if (!file)
			throw new NotFoundException("No proof of payment was uploaded for this purchase payment.")
		return new StreamableFile(file.bytes, {
			type: file.contentType,
			disposition: `attachment; filename="${file.fileName}"`,
			length: file.bytes.length,
		})
	}

	private async file(session: UserSession, id: number) {
		const actor = await requireCompanyActor(session?.user?.id)
		const source = await this.books.getCashDisbursementPaymentProof(id, actor.id)
		if (source.companyId !== actor.companyId)
			throw new ForbiddenException("The payment is outside the active workspace.")
		const attachment = source.attachment
		if (!attachment?.attachmentKey) return null
		assertCompanyStorageKey(attachment.attachmentKey, actor.companyId)
		if (!attachment.attachmentKey.startsWith(`companies/${actor.companyId}/payment-proofs/`))
			throw new ForbiddenException("The saved proof is outside the payment proof folder.")
		let bytes: Buffer
		try {
			bytes = await this.storage.getFile(attachment.attachmentKey, MAX_UPLOAD_BYTES)
		} catch (error) {
			const failure = error as { code?: string; name?: string }
			if (failure.code === "ENOENT" || ["NotFound", "NoSuchKey"].includes(failure.name ?? ""))
				throw new NotFoundException("The uploaded payment proof was not found.")
			throw new ServiceUnavailableException(
				"The uploaded payment proof is temporarily unavailable."
			)
		}
		const type = detectUploadType(bytes)
		if (
			!type ||
			(attachment.contentType && attachment.contentType !== type.mime) ||
			(attachment.size !== null && attachment.size !== bytes.length)
		)
			throw new ServiceUnavailableException("The saved payment proof failed verification.")
		validateUpload(
			{ buffer: bytes, size: bytes.length, mimetype: type.mime } as Express.Multer.File,
			"payment-proofs"
		)
		let fileName = (attachment.fileName || `payment-proof.${type.extension}`)
			.replace(/[^a-zA-Z0-9._-]/g, "_")
			.slice(0, 160)
		if (!/\.(?:png|jpe?g|webp|pdf|tiff?)$/i.test(fileName)) fileName += `.${type.extension}`
		return { bytes, contentType: type.mime, fileName }
	}
}
