import {
	ConflictException,
	Controller,
	ForbiddenException,
	Get,
	Header,
	NotFoundException,
	Param,
	ParseIntPipe,
	ParseUUIDPipe,
	StreamableFile,
} from "@nestjs/common"
import { Session, type UserSession } from "@thallesp/nestjs-better-auth"

import { requireCompanyActor } from "@/common/security/actor-policy"
import { RequireAnyPage } from "@/common/security/require-any-page"
import { DocumentArchiveService } from "@/modules/document-archive/document-archive.service"
import { renderQlegalInvoicePdf } from "@/modules/v1/sales-invoice-official-receipt/qlegal-invoice-pdf"
import { SalesInvoiceOfficialReceiptService } from "@/modules/v1/sales-invoice-official-receipt/sales-invoice-official-receipt.service"

import { LooseleafBooksService } from "./looseleaf-books.service"

const UUID = /^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/i

@Controller({ path: "looseleaf-books/source-documents", version: "1" })
export class SalesBookInvoiceController {
	constructor(
		private readonly books: LooseleafBooksService,
		private readonly documents: DocumentArchiveService,
		private readonly invoices: SalesInvoiceOfficialReceiptService
	) {}

	@Get(":id/invoice-documents")
	@RequireAnyPage("/accounting/sales-book-journal")
	@Header("Cache-Control", "private, no-store")
	async list(@Session() session: UserSession, @Param("id", ParseIntPipe) id: number) {
		const source = await this.source(session, id)
		return { documents: await this.invoiceDocuments(source) }
	}

	@Get(":id/invoice-documents/:documentId/content")
	@RequireAnyPage("/accounting/sales-book-journal")
	@Header("Cache-Control", "private, no-store")
	@Header("X-Content-Type-Options", "nosniff")
	async content(
		@Session() session: UserSession,
		@Param("id", ParseIntPipe) id: number,
		@Param("documentId", new ParseUUIDPipe({ version: "4" })) documentId: string
	) {
		const source = await this.source(session, id)
		if (!UUID.test(documentId)) throw new NotFoundException("Invoice document not found.")
		const documents = await this.invoiceDocuments(source)
		if (!documents.some(document => document.id === documentId))
			throw new NotFoundException("Invoice document not found.")
		const file = await this.documents.getContent(source.companyId, documentId)
		return this.pdf(file.bytes, file.filename)
	}

	@Get(":id/invoice-pdf")
	@RequireAnyPage("/accounting/sales-book-journal")
	@Header("Cache-Control", "private, no-store")
	@Header("X-Content-Type-Options", "nosniff")
	async currentPreview(@Session() session: UserSession, @Param("id", ParseIntPipe) id: number) {
		const source = await this.source(session, id)
		if ((await this.invoiceDocuments(source)).length)
			throw new ConflictException(
				"A saved invoice document exists. Open its saved version instead."
			)
		const invoice = await this.invoices.get(source.invoiceId, session.user.id)
		if (invoice.companyId !== source.companyId || invoice.status === "draft")
			throw new NotFoundException("No linked invoice is available for this Sales Book record.")
		const preview = await this.invoices.preview(source.invoiceId, session.user.id)
		const template = await this.invoices.getTemplate(
			source.companyId,
			"vat_invoice",
			session.user.id
		)
		// Legacy records without an archive receive a read-only preview, never a new saved version.
		const bytes = await renderQlegalInvoicePdf(invoice, preview, {
			...template,
			showDraftBadge: false,
		})
		return this.pdf(bytes, `current-invoice-${invoice.primaryDocumentNo}.pdf`)
	}

	private async source(session: UserSession, id: number) {
		const actor = await requireCompanyActor(session?.user?.id)
		const source = await this.books.resolveSalesBookInvoice(id, actor.id)
		if (source.companyId !== actor.companyId)
			throw new ForbiddenException("The requested invoice is outside the active workspace.")
		return source
	}

	private async invoiceDocuments(source: { companyId: string; invoiceId: number }) {
		const documents = await this.documents.list(source.companyId, {
			invoiceId: source.invoiceId,
			kind: "invoice",
		})
		return documents.filter(
			document => document.invoiceId === source.invoiceId && document.kind === "invoice"
		)
	}

	private pdf(bytes: Buffer, name: string) {
		const filename = name.replace(/[^a-zA-Z0-9._-]/g, "_").slice(0, 180)
		return new StreamableFile(bytes, {
			type: "application/pdf",
			disposition: `inline; filename="${filename}"`,
			length: bytes.length,
		})
	}
}
