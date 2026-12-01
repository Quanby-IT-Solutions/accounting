import { Controller } from "@nestjs/common"
import { Implement } from "@orpc/nest"
import { implement } from "@orpc/server"
import { AllowAnonymous, Session, type UserSession } from "@thallesp/nestjs-better-auth"

import { RequireAnyPage } from "@/common/security/require-any-page"
import { v1 } from "@/config/api-versions.config"

import { EinvoiceFunctionalService } from "./einvoice-functional.service"
import { OfflineSerialService } from "./offline-serial.service"

const REPORT_PAGES = [
	"/accounting/reports/invoices-issued-during-downtime",
	"/accounting/sales-invoice",
	"/accounting/trial-balance",
	"/accounting/financial-statements",
	"/accounting/bir-forms",
	"/accounting/manual-invoices",
] as const

@Controller()
export class EinvoiceFunctionalController {
	constructor(
		private readonly service: EinvoiceFunctionalService,
		private readonly offlineSerial: OfflineSerialService
	) {}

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
	@RequireAnyPage("/accounting/sales-invoice", "/accounting/company-profile", "/settings")
	async saveBranchSeries(@Session() session: UserSession) {
		return implement(v1.einvoiceFunctional.saveBranchSeries).handler(async ({ input }) =>
			this.service.saveBranchSeries(input, session.user.id)
		)
	}

	@Implement(v1.einvoiceFunctional.branchSeries)
	@RequireAnyPage("/accounting/sales-invoice", "/accounting/company-profile", "/settings")
	async branchSeries(@Session() session: UserSession) {
		return implement(v1.einvoiceFunctional.branchSeries).handler(async () =>
			this.service.branchSeries(session.user.id)
		)
	}

	@Implement(v1.einvoiceFunctional.branchDirectory)
	@RequireAnyPage("/accounting/sales-invoice", "/accounting/company-profile", "/settings")
	async branchDirectory(@Session() session: UserSession) {
		return implement(v1.einvoiceFunctional.branchDirectory).handler(async () =>
			this.service.branchDirectory(session.user.id)
		)
	}

	@Implement(v1.einvoiceFunctional.saveBranch)
	@RequireAnyPage("/accounting/company-profile", "/settings")
	async saveBranch(@Session() session: UserSession) {
		return implement(v1.einvoiceFunctional.saveBranch).handler(async ({ input }) =>
			this.service.saveBranch(input, session.user.id)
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

	@Implement(v1.einvoiceFunctional.customerLink)
	@RequireAnyPage("/accounting/sales-invoice")
	async customerLink(@Session() session: UserSession) {
		return implement(v1.einvoiceFunctional.customerLink).handler(async ({ input }) =>
			this.service.customerLink(input.id, session.user.id)
		)
	}

	@Implement(v1.einvoiceFunctional.revokeCustomerLinks)
	@RequireAnyPage("/accounting/sales-invoice")
	async revokeCustomerLinks(@Session() session: UserSession) {
		return implement(v1.einvoiceFunctional.revokeCustomerLinks).handler(async ({ input }) =>
			this.service.revokeCustomerLinks(input.id, session.user.id)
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

	@Implement(v1.einvoiceFunctional.syncOfflineSerial)
	@RequireAnyPage("/accounting/sales-invoice", "/accounting/offline-reconciliation")
	async syncOfflineSerial(@Session() session: UserSession) {
		return implement(v1.einvoiceFunctional.syncOfflineSerial).handler(async ({ input }) =>
			this.offlineSerial.sync(input, session.user.id)
		)
	}

	@Implement(v1.einvoiceFunctional.offlineReconciliation)
	@RequireAnyPage("/accounting/sales-invoice", "/accounting/offline-reconciliation")
	async offlineReconciliation(@Session() session: UserSession) {
		return implement(v1.einvoiceFunctional.offlineReconciliation).handler(async () =>
			this.offlineSerial.reconciliation(session.user.id)
		)
	}

	@Implement(v1.einvoiceFunctional.offlineSyncNoticePdf)
	@RequireAnyPage(
		"/accounting/sales-invoice",
		"/accounting/offline-reconciliation",
		...REPORT_PAGES
	)
	async offlineSyncNoticePdf(@Session() session: UserSession) {
		return implement(v1.einvoiceFunctional.offlineSyncNoticePdf).handler(async ({ input }) =>
			this.offlineSerial.noticePdf(input.id, session.user.id)
		)
	}

	@Implement(v1.einvoiceFunctional.downtimeInvoices)
	@RequireAnyPage(...REPORT_PAGES)
	async downtimeInvoices(@Session() session: UserSession) {
		return implement(v1.einvoiceFunctional.downtimeInvoices).handler(async ({ input }) =>
			this.offlineSerial.downtimeReport(input, session.user.id)
		)
	}

	@Implement(v1.einvoiceFunctional.downtimeInvoiceExport)
	@RequireAnyPage(...REPORT_PAGES)
	async downtimeInvoiceExport(@Session() session: UserSession) {
		return implement(v1.einvoiceFunctional.downtimeInvoiceExport).handler(async ({ input }) =>
			this.offlineSerial.downtimeExport(input, session.user.id)
		)
	}

	@Implement(v1.einvoiceFunctional.recordDowntimePaperInvoice)
	@RequireAnyPage(...REPORT_PAGES)
	async recordDowntimePaperInvoice(@Session() session: UserSession) {
		return implement(v1.einvoiceFunctional.recordDowntimePaperInvoice).handler(async ({ input }) =>
			this.offlineSerial.recordPaper(input, session.user.id)
		)
	}
}
