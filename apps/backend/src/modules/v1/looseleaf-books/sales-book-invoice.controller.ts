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
type InvoiceJournalKind = "sales_book" | "cash_receipts"

@Controller({ path: "looseleaf-books", version: "1" })
export class SalesBookInvoiceController {
	constructor(
		private readonly books: LooseleafBooksService,
		private readonly documents: DocumentArchiveService,
		private readonly invoices: SalesInvoiceOfficialReceiptService
	) {}

	@Get("source-documents/:id/invoice-documents")
	@RequireAnyPage("/accounting/sales-book-journal")
	@Header("Cache-Control", "private, no-store")
	async list(@Session() session: UserSession, @Param("id", ParseIntPipe) id: number) {
		return this.listSource(session, id, "sales_book")
	}

	@Get("source-documents/:id/invoice-documents/:documentId/content")
	@RequireAnyPage("/accounting/sales-book-journal")
	@Header("Cache-Control", "private, no-store")
	@Header("X-Content-Type-Options", "nosniff")
	async content(
		@Session() session: UserSession,
		@Param("id", ParseIntPipe) id: number,
		@Param("documentId", new ParseUUIDPipe({ version: "4" })) documentId: string
	) {
		return this.sourceContent(session, id, documentId, "sales_book")
	}

	@Get("source-documents/:id/invoice-pdf")
	@RequireAnyPage("/accounting/sales-book-journal")
	@Header("Cache-Control", "private, no-store")
	@Header("X-Content-Type-Options", "nosniff")
	async currentPreview(@Session() session: UserSession, @Param("id", ParseIntPipe) id: number) {
		return this.sourceCurrentPreview(session, id, "sales_book")
	}

	@Get("cash-receipts/source-documents/:id/invoice-documents")
	@RequireAnyPage("/accounting/cash-receipts-journal")
	@Header("Cache-Control", "private, no-store")
	async cashReceiptsList(@Session() session: UserSession, @Param("id", ParseIntPipe) id: number) {
		return this.listSource(session, id, "cash_receipts")
	}

	@Get("cash-receipts/source-documents/:id/invoice-documents/:documentId/content")
	@RequireAnyPage("/accounting/cash-receipts-journal")
	@Header("Cache-Control", "private, no-store")
	@Header("X-Content-Type-Options", "nosniff")
	async cashReceiptsContent(
		@Session() session: UserSession,
		@Param("id", ParseIntPipe) id: number,
		@Param("documentId", new ParseUUIDPipe({ version: "4" })) documentId: string
	) {
		return this.sourceContent(session, id, documentId, "cash_receipts")
	}

	@Get("cash-receipts/source-documents/:id/invoice-pdf")
	@RequireAnyPage("/accounting/cash-receipts-journal")
	@Header("Cache-Control", "private, no-store")
	@Header("X-Content-Type-Options", "nosniff")
	async cashReceiptsCurrentPreview(
		@Session() session: UserSession,
		@Param("id", ParseIntPipe) id: number
	) {
		return this.sourceCurrentPreview(session, id, "cash_receipts")
	}

	private async listSource(session: UserSession, id: number, kind: InvoiceJournalKind) {
		const source = await this.source(session, id, kind)
		return { documents: await this.invoiceDocuments(source) }
	}

	private async sourceContent(
		session: UserSession,
		id: number,
		documentId: string,
		kind: InvoiceJournalKind
	) {
		const source = await this.source(session, id, kind)
		if (!UUID.test(documentId)) throw new NotFoundException("Invoice document not found.")
		const documents = await this.invoiceDocuments(source)
		if (!documents.some(document => document.id === documentId))
			throw new NotFoundException("Invoice document not found.")
		const file = await this.documents.getContent(source.companyId, documentId, session.user.id)
		return this.pdf(file.bytes, file.filename)
	}

	private async sourceCurrentPreview(session: UserSession, id: number, kind: InvoiceJournalKind) {
		const source = await this.source(session, id, kind)
		if ((await this.invoiceDocuments(source)).length)
			throw new ConflictException(
				"A saved invoice document exists. Open its saved version instead."
			)
		const invoice = await this.invoices.get(source.invoiceId, session.user.id)
		if (invoice.companyId !== source.companyId || invoice.status === "draft")
			throw new NotFoundException("No linked invoice is available for this journal record.")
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

	private async source(session: UserSession, id: number, kind: InvoiceJournalKind) {
		const actor = await requireCompanyActor(session?.user?.id)
		const source =
			kind === "cash_receipts"
				? await this.books.resolveCashReceiptsInvoice(id, actor.id)
				: await this.books.resolveSalesBookInvoice(id, actor.id)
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
