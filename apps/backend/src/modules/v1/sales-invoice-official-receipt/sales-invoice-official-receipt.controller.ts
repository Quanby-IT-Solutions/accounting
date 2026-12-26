import {
	Controller,
	Get,
	Header,
	HttpException,
	Param,
	ParseIntPipe,
	StreamableFile,
	Version,
} from "@nestjs/common"
import { Implement } from "@orpc/nest"
import { implement, ORPCError } from "@orpc/server"
import { Session, type UserSession } from "@thallesp/nestjs-better-auth"

import { QlegalAccess, QlegalActor } from "@/common/qlegal/qlegal-access"
import { AuditPageDenial } from "@/common/security/audit-page-denial"
import { RequireAnyPage } from "@/common/security/require-any-page"
import { v1 } from "@/config/api-versions.config"

import { InvoicePreviewRefused } from "./invoice-totals-preview"
import { QlegalServiceInvoicesService } from "./qlegal-service-invoices.service"
import { SalesInvoiceOfficialReceiptService } from "./sales-invoice-official-receipt.service"

async function templateResponse<T>(operation: Promise<T>): Promise<T> {
	try {
		return await operation
	} catch (error) {
		if (error instanceof HttpException) {
			const status = error.getStatus()
			if ([400, 401, 403, 404, 409].includes(status)) {
				throw new ORPCError(
					status === 401
						? "UNAUTHORIZED"
						: status === 403
							? "FORBIDDEN"
							: status === 409
								? "CONFLICT"
								: status === 400
									? "BAD_REQUEST"
									: "NOT_FOUND",
					{
						message: error.message,
					}
				)
			}
		}
		throw error
	}
}

/** INV-5 (AC3): a refused preview names its lines and fields in `data.fieldErrors`. */
async function previewResponse<T>(operation: Promise<T>): Promise<T> {
	try {
		return await operation
	} catch (error) {
		if (error instanceof InvoicePreviewRefused)
			throw new ORPCError("BAD_REQUEST", {
				message: error.message,
				data: { fieldErrors: error.fieldErrors },
			})
		return templateResponse(Promise.reject(error))
	}
}

@Controller()
export class SalesInvoiceOfficialReceiptController {
	constructor(
		private readonly service: SalesInvoiceOfficialReceiptService,
		private readonly qlegal: QlegalServiceInvoicesService
	) {}

	@Implement(v1.salesInvoices.list)
	async list(@Session() session: UserSession) {
		return implement(v1.salesInvoices.list).handler(async ({ input }) =>
			this.service.list(input ?? {}, session.user.id)
		)
	}

	@Implement(v1.salesInvoices.get)
	@QlegalAccess()
	async get(@QlegalActor() actorId: string) {
		return implement(v1.salesInvoices.get).handler(async ({ input }) =>
			this.service.getAuditedDetailView(input.id, actorId)
		)
	}

	// DLV-3 (RF-6, P15): a scanned QR's invoice ID grants nothing. The invoice
	// grant is required and a refusal audited; the invoice must be in this
	// account's company and branch scope (404 otherwise, disclosing nothing).
	@Implement(v1.salesInvoices.scanLookup)
	@RequireAnyPage("/accounting/sales-invoice")
	@AuditPageDenial({ module: "sales-invoice", entityName: "Sales invoice scan" })
	async scanLookup(@Session() session: UserSession) {
		return implement(v1.salesInvoices.scanLookup).handler(async ({ input }) =>
			this.service.scanLookup(input.id, session.user.id)
		)
	}

	@Implement(v1.salesInvoices.create)
	@RequireAnyPage("/accounting/sales-invoice", "/accounting/sales-invoice-official-receipt")
	// INV-4 (AC5): a refused draft save answers the same 403 and is audited once.
	@AuditPageDenial({ module: "sales-invoice", entityName: "Sales invoice draft" })
	async create(@Session() session: UserSession) {
		return implement(v1.salesInvoices.create).handler(async ({ input }) =>
			templateResponse(
				this.service.create(
					{ ...input, cashierId: session.user.id },
					input.saveAsDraft ? { draftOnly: true } : {},
					session.user.id
				)
			)
		)
	}

	@Implement(v1.salesInvoices.update)
	@RequireAnyPage("/accounting/sales-invoice", "/accounting/sales-invoice-official-receipt")
	@AuditPageDenial({ module: "sales-invoice", entityName: "Sales invoice draft" })
	async update(@Session() session: UserSession) {
		return implement(v1.salesInvoices.update).handler(async ({ input }) =>
			templateResponse(
				this.service.update({ ...input, cashierId: session.user.id }, session.user.id)
			)
		)
	}

	@Implement(v1.salesInvoices.post)
	@RequireAnyPage("/accounting/sales-invoice", "/accounting/sales-invoice-official-receipt")
	// INV-8 (AC5): a refused post answers the same 403 and is audited once.
	@AuditPageDenial({ module: "sales-invoice", entityName: "Sales invoice post" })
	async post(@Session() session: UserSession) {
		return implement(v1.salesInvoices.post).handler(async ({ input }) =>
			templateResponse(this.service.post(input.id, session.user.id))
		)
	}

	@Implement(v1.salesInvoices.getVatRemittanceReferences)
	@RequireAnyPage("/accounting/sales-invoice", "/accounting/sales-invoice-official-receipt")
	async getVatRemittanceReferences(@Session() session: UserSession) {
		return implement(v1.salesInvoices.getVatRemittanceReferences).handler(({ input }) =>
			templateResponse(this.service.getVatRemittanceReferences(input.id, session.user.id))
		)
	}

	@Implement(v1.salesInvoices.saveVatRemittanceReferences)
	@RequireAnyPage("/accounting/sales-invoice", "/accounting/sales-invoice-official-receipt")
	@AuditPageDenial({ module: "sales-invoice", entityName: "VAT remittance references" })
	async saveVatRemittanceReferences(@Session() session: UserSession) {
		return implement(v1.salesInvoices.saveVatRemittanceReferences).handler(({ input }) =>
			templateResponse(
				this.service.saveVatRemittanceReferences(input.id, input.references, session.user.id)
			)
		)
	}

	@Implement(v1.salesInvoices.recordQlegalPlatformFee)
	@QlegalAccess()
	@RequireAnyPage("/accounting/sales-invoice", "/accounting/sales-invoice-official-receipt")
	async recordQlegalPlatformFee(@QlegalActor() actorId: string) {
		return implement(v1.salesInvoices.recordQlegalPlatformFee).handler(async ({ input }) =>
			this.service.recordQlegalPlatformFee(input, actorId)
		)
	}

	@Implement(v1.salesInvoices.recordQlegalSalesInvoice)
	@RequireAnyPage("/accounting/sales-invoice", "/accounting/sales-invoice-official-receipt")
	async recordQlegalSalesInvoice(@Session() session: UserSession) {
		return implement(v1.salesInvoices.recordQlegalSalesInvoice).handler(async ({ input }) =>
			this.service.recordQlegalSalesInvoice(
				{ ...input, cashierId: session.user.id },
				session.user.id
			)
		)
	}

	@Implement(v1.salesInvoices.recordQlegalServiceInvoice)
	@QlegalAccess()
	@RequireAnyPage("/accounting/sales-invoice", "/accounting/sales-invoice-official-receipt")
	async recordQlegalServiceInvoice(@QlegalActor() actorId: string) {
		return implement(v1.salesInvoices.recordQlegalServiceInvoice).handler(async ({ input }) =>
			this.qlegal.create(input, actorId)
		)
	}

	@Implement(v1.salesInvoices.getQlegalInvoicePdf)
	@QlegalAccess()
	async getQlegalInvoicePdf(@QlegalActor() actorId: string) {
		return implement(v1.salesInvoices.getQlegalInvoicePdf).handler(async ({ input }) =>
			this.qlegal.getPdf(input.id, actorId)
		)
	}

	@Get("sales-invoice-official-receipt/qlegal/service-invoices/:id/pdf/content")
	@Version("1")
	@QlegalAccess()
	@Header("Cache-Control", "private, no-store")
	@Header("X-Content-Type-Options", "nosniff")
	async getQlegalInvoicePdfContent(
		@Param("id", ParseIntPipe) id: number,
		@QlegalActor() actorId: string
	) {
		const bytes = await this.qlegal.getPdfContent(id, actorId)
		return new StreamableFile(bytes, {
			type: "application/pdf",
			disposition: `attachment; filename="service-invoice-${id}.pdf"`,
			length: bytes.length,
		})
	}

	@Implement(v1.salesInvoices.preview)
	async preview(@Session() session: UserSession) {
		return implement(v1.salesInvoices.preview).handler(async ({ input }) =>
			templateResponse(this.service.getAuditedPreview(input.id, session.user.id))
		)
	}

	@Implement(v1.salesInvoices.previewTotals)
	@RequireAnyPage("/accounting/sales-invoice", "/accounting/sales-invoice-official-receipt")
	// INV-5 (AC5): a refused totals preview answers the same 403 and is audited once.
	@AuditPageDenial({ module: "sales-invoice", entityName: "Sales invoice preview" })
	async previewTotals(@Session() session: UserSession) {
		return implement(v1.salesInvoices.previewTotals).handler(async ({ input }) =>
			previewResponse(this.service.previewTotals(input, session.user.id))
		)
	}

	@Implement(v1.salesInvoices.recordPrint)
	@RequireAnyPage("/accounting/sales-invoice", "/accounting/sales-invoice-official-receipt")
	async recordPrint(@Session() session: UserSession) {
		return implement(v1.salesInvoices.recordPrint).handler(async ({ input }) =>
			templateResponse(this.service.recordPrint(input, session.user.id))
		)
	}

	@Implement(v1.salesInvoices.getTemplate)
	async getTemplate(@Session() session: UserSession) {
		return implement(v1.salesInvoices.getTemplate).handler(async ({ input }) =>
			templateResponse(
				this.service.getTemplate(input.companyId, input.templateType, session.user.id)
			)
		)
	}

	@Implement(v1.salesInvoices.updateTemplate)
	@RequireAnyPage("/accounting/receipt-template")
	// SET-3 (G08, P15): a refused template save is audited.
	@AuditPageDenial({ module: "receipt-template", entityName: "Invoice template" })
	async updateTemplate(@Session() session: UserSession) {
		return implement(v1.salesInvoices.updateTemplate).handler(async ({ input }) =>
			templateResponse(this.service.updateTemplate(input, session.user.id))
		)
	}
}
