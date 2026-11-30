import { Controller } from "@nestjs/common"
import { Implement } from "@orpc/nest"
import { implement } from "@orpc/server"
import { AllowAnonymous, Session, type UserSession } from "@thallesp/nestjs-better-auth"

import { RequireAnyPage } from "@/common/security/require-any-page"
import { v1 } from "@/config/api-versions.config"

import { EinvoiceFunctionalService } from "./einvoice-functional.service"

@Controller()
export class EinvoiceFunctionalController {
	constructor(private readonly service: EinvoiceFunctionalService) {}

	@Implement(v1.einvoiceFunctional.schemaStatus)
	@RequireAnyPage(
		"/accounting/sales-invoice",
		"/accounting/company-profile",
		"/accounting/receipts"
	)
	async schemaStatus() {
		return implement(v1.einvoiceFunctional.schemaStatus).handler(async () =>
			this.service.schemaStatus()
		)
	}

	@Implement(v1.einvoiceFunctional.statutoryBook)
	@RequireAnyPage("/accounting/sales-book-journal", "/accounting/statutory-sales-books")
	async statutoryBook(@Session() session: UserSession) {
		return implement(v1.einvoiceFunctional.statutoryBook).handler(async ({ input }) =>
			this.service.statutoryBook(input, session.user.id)
		)
	}

	@Implement(v1.einvoiceFunctional.manualInvoices)
	@RequireAnyPage("/accounting/sales-invoice", "/accounting/manual-invoices")
	async manualInvoices(@Session() session: UserSession) {
		return implement(v1.einvoiceFunctional.manualInvoices).handler(async ({ input }) =>
			this.service.manualInvoices(input, session.user.id)
		)
	}

	@Implement(v1.einvoiceFunctional.reserveOfflineBlock)
	@RequireAnyPage("/accounting/sales-invoice")
	async reserveOfflineBlock(@Session() session: UserSession) {
		return implement(v1.einvoiceFunctional.reserveOfflineBlock).handler(async ({ input }) =>
			this.service.reserveOfflineBlock(input, session.user.id)
		)
	}

	@Implement(v1.einvoiceFunctional.offlineBlocks)
	@RequireAnyPage("/accounting/sales-invoice")
	async offlineBlocks(@Session() session: UserSession) {
		return implement(v1.einvoiceFunctional.offlineBlocks).handler(async () =>
			this.service.offlineBlocks(session.user.id)
		)
	}

	@Implement(v1.einvoiceFunctional.saveBranchSeries)
	@RequireAnyPage("/accounting/sales-invoice")
	async saveBranchSeries(@Session() session: UserSession) {
		return implement(v1.einvoiceFunctional.saveBranchSeries).handler(async ({ input }) =>
			this.service.saveBranchSeries(input, session.user.id)
		)
	}

	@Implement(v1.einvoiceFunctional.branchSeries)
	@RequireAnyPage("/accounting/sales-invoice")
	async branchSeries(@Session() session: UserSession) {
		return implement(v1.einvoiceFunctional.branchSeries).handler(async () =>
			this.service.branchSeries(session.user.id)
		)
	}

	@Implement(v1.einvoiceFunctional.sendReceipt)
	@RequireAnyPage("/accounting/receipts")
	async sendReceipt(@Session() session: UserSession) {
		return implement(v1.einvoiceFunctional.sendReceipt).handler(async ({ input }) =>
			this.service.sendReceipt(input.id, session.user.id)
		)
	}

	@Implement(v1.einvoiceFunctional.sendToBuyer)
	@RequireAnyPage("/accounting/sales-invoice")
	async sendToBuyer(@Session() session: UserSession) {
		return implement(v1.einvoiceFunctional.sendToBuyer).handler(async ({ input }) =>
			this.service.sendToBuyer(input.id, session.user.id)
		)
	}

	@AllowAnonymous()
	@Implement(v1.einvoiceFunctional.publicInvoice)
	async publicInvoice() {
		return implement(v1.einvoiceFunctional.publicInvoice).handler(async ({ input }) =>
			this.service.publicInvoice(input.token)
		)
	}

	@AllowAnonymous()
	@Implement(v1.einvoiceFunctional.publicInvoicePdf)
	async publicInvoicePdf() {
		return implement(v1.einvoiceFunctional.publicInvoicePdf).handler(async ({ input }) =>
			this.service.publicInvoicePdf(input.token)
		)
	}
}
