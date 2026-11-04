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
import { createHash } from "node:crypto"
import { readFile } from "node:fs/promises"
import { resolve } from "node:path"
import { Session, type UserSession } from "@thallesp/nestjs-better-auth"

import { requireCompanyActor } from "@/common/security/actor-policy"
import { RequireAnyPage } from "@/common/security/require-any-page"
import { S3Service } from "@/modules/s3/s3.service"
import { StorageAccessService } from "@/modules/upload/storage-access.service"
import { detectUploadType, MAX_UPLOAD_BYTES, validateUpload } from "@/modules/upload/upload-policy"

import { LooseleafBooksService } from "./looseleaf-books.service"

const SAMPLE_KEYS = new Set([
	"seed/supplier-invoices/APX-2026-1001.svg",
	"seed/supplier-invoices/RYS-2026-0044.svg",
	"seed/supplier-invoices/APX-2026-0990.svg",
	"seed/supplier-invoices/RYS-2026-0009.svg",
])
const SAMPLE_SHA256 = "d20454ff4c76e1f991f2a09f2d14dc7fcf3988b3f13d45e5156826c6bdffee72"

@Controller({ path: "looseleaf-books/purchases/source-documents", version: "1" })
export class PurchasesBookInvoiceController {
	constructor(
		private readonly books: LooseleafBooksService,
		private readonly storage: S3Service,
		private readonly access: StorageAccessService
	) {}

	@Get(":id/supplier-invoice")
	@RequireAnyPage("/accounting/purchases-book-journal")
	@Header("Cache-Control", "private, no-store")
	async metadata(@Session() session: UserSession, @Param("id", ParseIntPipe) id: number) {
		const file = await this.file(session, id)
		if (!file) return { attachment: null }
		return {
			attachment: {
				fileName: file.fileName,
				contentType: file.contentType,
				size: file.size,
				isSample: file.isSample,
			},
		}
	}

	@Get(":id/supplier-invoice/content")
	@RequireAnyPage("/accounting/purchases-book-journal")
	@Header("Cache-Control", "private, no-store")
	@Header("X-Content-Type-Options", "nosniff")
	async content(@Session() session: UserSession, @Param("id", ParseIntPipe) id: number) {
		const file = await this.file(session, id)
		if (!file) throw new NotFoundException("No supplier invoice was uploaded for this purchase.")
		return new StreamableFile(file.bytes, {
			type: file.contentType,
			disposition: `attachment; filename="${file.fileName}"`,
			length: file.bytes.length,
		})
	}

	private async file(session: UserSession, id: number) {
		const actor = await requireCompanyActor(session?.user?.id)
		const source = await this.books.getPurchasesBookInvoiceAttachment(id, actor.id)
		if (source.companyId !== actor.companyId)
			throw new ForbiddenException("The supplier invoice is outside the active workspace.")
		const attachment = source.attachment
		if (!attachment?.attachmentKey) return null
		const key = attachment.attachmentKey
		if (key.startsWith("seed/")) {
			if (
				!SAMPLE_KEYS.has(key) ||
				attachment.attachmentUrl !== "/sample-supplier-invoice.svg" ||
				attachment.contentType !== "image/svg+xml"
			)
				throw new ForbiddenException("The saved supplier invoice sample is unavailable.")
			// The exact packaged sample is retained for seeded records; no row-supplied URL is fetched.
			const bytes = await readFile(
				resolve(__dirname, "../../../assets/sample-supplier-invoice.svg")
			)
			if (createHash("sha256").update(bytes).digest("hex") !== SAMPLE_SHA256)
				throw new ServiceUnavailableException("The supplier invoice sample failed verification.")
			return {
				bytes,
				fileName: "sample-supplier-invoice.svg",
				contentType: "image/svg+xml",
				size: bytes.length,
				isSample: true,
			}
		}
		if (
			!key.startsWith(`companies/${actor.companyId}/supplier-invoices/`) &&
			!key.startsWith("supplier-invoices/")
		)
			throw new ForbiddenException(
				"The supplier invoice attachment is outside its permitted folder."
			)
		await this.access.authorize(key, actor.id)
		let bytes: Buffer
		try {
			bytes = await this.storage.getFile(key, MAX_UPLOAD_BYTES)
		} catch (error) {
			const failure = error as { code?: string; name?: string }
			if (failure.code === "ENOENT" || ["NotFound", "NoSuchKey"].includes(failure.name ?? ""))
				throw new NotFoundException("The uploaded supplier invoice file was not found.")
			throw new ServiceUnavailableException(
				"The saved supplier invoice is temporarily unavailable."
			)
		}
		const type = detectUploadType(bytes)
		if (
			!type ||
			(attachment.contentType && attachment.contentType !== type.mime) ||
			(attachment.size !== null && attachment.size !== bytes.length)
		)
			throw new ServiceUnavailableException("The saved supplier invoice failed verification.")
		validateUpload(
			{ buffer: bytes, size: bytes.length, mimetype: type.mime } as Express.Multer.File,
			"supplier-invoices"
		)
		let fileName = (attachment.fileName || `supplier-invoice.${type.extension}`)
			.replace(/[^a-zA-Z0-9._-]/g, "_")
			.slice(0, 160)
		if (!/\.(?:png|jpe?g|webp|pdf|tiff?)$/i.test(fileName)) fileName += `.${type.extension}`
		return { bytes, fileName, contentType: type.mime, size: bytes.length, isSample: false }
	}
}
