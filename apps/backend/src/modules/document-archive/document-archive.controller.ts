import {
	BadRequestException,
	Controller,
	Get,
	Header,
	Param,
	ParseUUIDPipe,
	Post,
	Query,
	StreamableFile,
} from "@nestjs/common"
import { Session, type UserSession } from "@thallesp/nestjs-better-auth"

import { AuditPageDenial } from "@/common/security/audit-page-denial"
import { RequireAnyPage } from "@/common/security/require-any-page"

import { ArchiveAccessService } from "./archive-access.service"
import { DocumentArchiveService } from "./document-archive.service"

function recordId(value: string | undefined) {
	if (value === undefined) return undefined
	if (!/^[1-9]\d{0,15}$/.test(value) || !Number.isSafeInteger(Number(value)))
		throw new BadRequestException("Select a valid invoice or payment.")
	return Number(value)
}

@Controller({ path: "accounting/documents", version: "1" })
@RequireAnyPage("/accounting/sales-invoice", "/accounting/sales-invoice-official-receipt")
// A refused saved document (list, content, retry) is audited (INV-2, P15).
@AuditPageDenial({ module: "document-archive", entityName: "Saved document" })
export class DocumentArchiveController {
	constructor(
		private readonly documents: DocumentArchiveService,
		private readonly access: ArchiveAccessService
	) {}

	@Get()
	@Header("Cache-Control", "private, no-store")
	async list(
		@Session() session: UserSession,
		@Query("invoiceId") invoice?: string,
		@Query("paymentId") payment?: string
	) {
		const invoiceId = recordId(invoice)
		const paymentId = recordId(payment)
		if (!invoiceId && !paymentId)
			throw new BadRequestException("Select an invoice or payment to view its saved documents.")
		const scope = await this.access.authorizeList(session?.user?.id, { invoiceId, paymentId })
		const documents = await this.documents.list(scope.companyId, { invoiceId, paymentId })
		await this.access.recordArchiveLookup(scope, documents.length)
		return { documents }
	}

	@Get(":id/content")
	@Header("Cache-Control", "private, no-store")
	@Header("X-Content-Type-Options", "nosniff")
	async content(
		@Session() session: UserSession,
		@Param("id", new ParseUUIDPipe({ version: "4" })) id: string
	) {
		const scope = await this.access.authorizeDocument(session?.user?.id, id)
		const file = await this.documents.getContent(scope.companyId, id, scope.actor.id)
		await this.access.recordDocumentDelivery(scope, "pdf", file.bytes)
		const filename = file.filename.replace(/[^a-zA-Z0-9._-]/g, "_").slice(0, 180)
		return new StreamableFile(file.bytes, {
			type: "application/pdf",
			disposition: `inline; filename="${filename}"`,
			length: file.bytes.length,
		})
	}

	@Post(":id/retry")
	@Header("Cache-Control", "private, no-store")
	async retry(
		@Session() session: UserSession,
		@Param("id", new ParseUUIDPipe({ version: "4" })) id: string
	) {
		const scope = await this.access.authorizeDocument(session?.user?.id, id, { write: true })
		const ready = await this.documents.processDocument(scope.companyId, id)
		return { status: ready ? "ready" : "pending" }
	}

	@Post(":id/qr-copy")
	@Header("Cache-Control", "private, no-store")
	async saveQrCopy(
		@Session() session: UserSession,
		@Param("id", new ParseUUIDPipe({ version: "4" })) id: string
	) {
		const scope = await this.access.authorizeDocument(session?.user?.id, id, { write: true })
		return this.documents.refreshInvoiceQr(scope.companyId, scope.invoiceId, scope.actor.id)
	}
}
