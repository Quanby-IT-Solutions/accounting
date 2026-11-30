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

import { requireCompanyActor } from "@/common/security/actor-policy"
import { RequireAnyPage } from "@/common/security/require-any-page"

import { DocumentArchiveService } from "./document-archive.service"

function recordId(value: string | undefined) {
	if (value === undefined) return undefined
	if (!/^[1-9]\d{0,15}$/.test(value) || !Number.isSafeInteger(Number(value)))
		throw new BadRequestException("Select a valid invoice or payment.")
	return Number(value)
}

@Controller({ path: "accounting/documents", version: "1" })
@RequireAnyPage(
	"/accounting/sales-invoice",
	"/accounting/sales-invoice-official-receipt",
	"/accounting/receipts"
)
export class DocumentArchiveController {
	constructor(private readonly documents: DocumentArchiveService) {}

	@Get()
	@Header("Cache-Control", "private, no-store")
	async list(
		@Session() session: UserSession,
		@Query("invoiceId") invoice?: string,
		@Query("paymentId") payment?: string
	) {
		const actor = await requireCompanyActor(session?.user?.id)
		const invoiceId = recordId(invoice)
		const paymentId = recordId(payment)
		if (!invoiceId && !paymentId)
			throw new BadRequestException("Select an invoice or payment to view its saved documents.")
		return { documents: await this.documents.list(actor.companyId, { invoiceId, paymentId }) }
	}

	@Get(":id/content")
	@Header("Cache-Control", "private, no-store")
	@Header("X-Content-Type-Options", "nosniff")
	async content(
		@Session() session: UserSession,
		@Param("id", new ParseUUIDPipe({ version: "4" })) id: string
	) {
		const actor = await requireCompanyActor(session?.user?.id)
		const file = await this.documents.getContent(actor.companyId, id, session.user.id)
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
		const actor = await requireCompanyActor(session?.user?.id)
		const ready = await this.documents.processDocument(actor.companyId, id)
		return { status: ready ? "ready" : "pending" }
	}
}
