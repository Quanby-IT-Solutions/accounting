import {
	BadRequestException,
	Controller,
	Header,
	HttpCode,
	Param,
	Post,
	SetMetadata,
	StreamableFile,
	UnauthorizedException,
} from "@nestjs/common"
import { Session, type UserSession } from "@thallesp/nestjs-better-auth"

import { AUDIT_PAGE_DENIAL, type PageDenialAudit } from "@/common/security/audit-page-denial"
import { RequireAnyPage } from "@/common/security/require-any-page"

import { InvoiceAuditExportService } from "./invoice-audit-export.service"

/**
 * INV-15: a page-grant or read-only refusal of the audit history download is
 * audited (P15). Exactly `@AuditPageDenial(...)`
 * (`SetMetadata(AUDIT_PAGE_DENIAL, audit)`).
 */
const invoiceAuditHistoryAudit: PageDenialAudit = {
	module: "sales-invoice",
	entityName: "Invoice audit history",
}

@Controller({ path: "invoice-audit", version: "1" })
@RequireAnyPage("/accounting/sales-invoice")
export class InvoiceAuditExportController {
	constructor(private readonly service: InvoiceAuditExportService) {}

	@Post(":id")
	@SetMetadata(AUDIT_PAGE_DENIAL, invoiceAuditHistoryAudit)
	@HttpCode(200)
	@Header("Cache-Control", "private, no-store")
	@Header("X-Content-Type-Options", "nosniff")
	async download(@Session() session: UserSession | undefined, @Param("id") id: string) {
		if (!session?.user?.id) throw new UnauthorizedException("Authentication required.")
		const invoiceId = Number(id)
		if (!/^[1-9]\d{0,9}$/.test(id) || invoiceId > 2_147_483_647)
			throw new BadRequestException("Select a valid invoice.")

		const { bytes, number } = await this.service.export(session.user.id, invoiceId)
		const safeNumber = number.replace(/[^a-zA-Z0-9_-]/g, "-").slice(0, 100)
		return new StreamableFile(bytes, {
			type: "application/json; charset=utf-8",
			disposition: `attachment; filename="invoice-audit-${safeNumber}.json"`,
			length: bytes.length,
		})
	}
}
