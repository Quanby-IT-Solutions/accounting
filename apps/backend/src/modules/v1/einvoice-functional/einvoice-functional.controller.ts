import { Controller, Header, Req, SetMetadata } from "@nestjs/common"
import { Implement } from "@orpc/nest"
import { implement } from "@orpc/server"
import { AllowAnonymous, Session, type UserSession } from "@thallesp/nestjs-better-auth"

import { AUDIT_PAGE_DENIAL, type PageDenialAudit } from "@/common/security/audit-page-denial"
import { RequireAnyPage } from "@/common/security/require-any-page"
import { v1 } from "@/config/api-versions.config"

import {
	assertDirectBranchSaveAllowed,
	branchApprovalRequired,
	openBranchRequests,
} from "../branch-requests/branch-approval"
import {
	branchSaveAudit,
	branchSeriesSaveAudit,
	requireBranchAdministrator,
	type BranchSetupRequest,
} from "./branch-setup-audit"
import { EinvoiceFunctionalService } from "./einvoice-functional.service"
import { OfflineSerialService } from "./offline-serial.service"

const REPORT_PAGES = [
	"/accounting/reports/invoices-issued-during-downtime",
	"/accounting/sales-invoice",
	"/accounting/manual-invoices",
] as const

const buyerLinkAudit: PageDenialAudit = {
	module: "sales-invoice",
	entityName: "Buyer invoice link",
}
const buyerEmailAudit: PageDenialAudit = {
	module: "sales-invoice",
	entityName: "Buyer invoice email",
}
const deliveryHistoryAudit: PageDenialAudit = {
	module: "sales-invoice",
	entityName: "Buyer delivery history",
}
// DLV-5: showing an invoice's active buyer share again (the mobile app reuses
// it before creating a new one) audits a page-grant refusal; same 403.
const buyerShareRevealAudit: PageDenialAudit = {
	module: "sales-invoice",
	entityName: "Buyer invoice share",
}
// The public code shown beside an issued invoice audits a page-grant refusal; same 403.
const printedInvoiceQrAudit: PageDenialAudit = {
	module: "sales-invoice",
	entityName: "Printed invoice QR",
}
// OFF-5: the manual invoice history (legacy rows) and the paper register rows
// it reads from the downtime report audit their page-grant refusals.
const manualInvoiceHistoryAudit: PageDenialAudit = {
	module: "manual-invoices",
	entityName: "Manual invoice history",
}
const downtimeReportAudit: PageDenialAudit = {
	module: "manual-invoices",
	entityName: "Downtime invoice report",
}

// OFF-7: the downtime report export audits its page-grant refusals.
const downtimeExportAudit: PageDenialAudit = {
	module: "manual-invoices",
	entityName: "Downtime report export",
}

// OFF-8: recording a paper original audits its page-grant and read-only
// refusals; the 403 is unchanged.
const downtimePaperRecordAudit: PageDenialAudit = {
	module: "manual-invoices",
	entityName: "Downtime paper record",
}
// OFF-6: the offline number history, the reconciliation and its notices audit
// their page-grant refusals.
const offlineNumbersAudit: PageDenialAudit = {
	module: "offline-reconciliation",
	entityName: "Offline number blocks",
}
const offlineReconciliationAudit: PageDenialAudit = {
	module: "offline-reconciliation",
	entityName: "Offline reconciliation",
}
const offlineNoticeAudit: PageDenialAudit = {
	module: "offline-reconciliation",
	entityName: "Offline sync adjustment notice",
}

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
		"/accounting/invoice-setup"
	)
	async schemaStatus() {
		return implement(v1.einvoiceFunctional.schemaStatus).handler(async () =>
			this.service.schemaStatus()
		)
	}

	@Implement(v1.einvoiceFunctional.manualInvoices)
	@RequireAnyPage("/accounting/sales-invoice", "/accounting/manual-invoices")
	@SetMetadata(AUDIT_PAGE_DENIAL, manualInvoiceHistoryAudit)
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
	@SetMetadata(AUDIT_PAGE_DENIAL, offlineNumbersAudit)
	async offlineBlocks(@Session() session: UserSession) {
		return implement(v1.einvoiceFunctional.offlineBlocks).handler(async () =>
			this.service.offlineBlocks(session.user.id)
		)
	}

	@Implement(v1.einvoiceFunctional.saveBranchSeries)
	@RequireAnyPage("/accounting/sales-invoice", "/accounting/company-profile")
	// SET-5 (P15, G08): refused saves are audited; same 403.
	@SetMetadata(AUDIT_PAGE_DENIAL, branchSeriesSaveAudit)
	async saveBranchSeries(@Session() session: UserSession, @Req() request?: BranchSetupRequest) {
		await requireBranchAdministrator(request, "series")
		return implement(v1.einvoiceFunctional.saveBranchSeries).handler(async ({ input }) =>
			this.service.saveBranchSeries(input, session.user.id)
		)
	}

	@Implement(v1.einvoiceFunctional.branchSeries)
	@RequireAnyPage(
		"/accounting/sales-invoice",
		"/accounting/company-profile",
		"/accounting/invoice-setup"
	)
	async branchSeries(@Session() session: UserSession) {
		return implement(v1.einvoiceFunctional.branchSeries).handler(async () =>
			this.service.branchSeries(session.user.id)
		)
	}

	@Implement(v1.einvoiceFunctional.branchDirectory)
	@RequireAnyPage(
		"/accounting/sales-invoice",
		"/accounting/company-profile",
		"/accounting/invoice-setup"
	)
	async branchDirectory(@Session() session: UserSession) {
		return implement(v1.einvoiceFunctional.branchDirectory).handler(async () => {
			const listed = await this.service.branchDirectory(session.user.id)
			const directory =
				listed.ready && listed.canWrite
					? { ...listed, newSeries: await this.service.newBranchSeries(session.user.id) }
					: listed
			if (!branchApprovalRequired()) return directory
			return {
				...directory,
				approvalRequired: true,
				requests: directory.canWrite ? await openBranchRequests(session.user.id) : [],
			}
		})
	}

	@Implement(v1.einvoiceFunctional.saveBranch)
	@RequireAnyPage("/accounting/company-profile")
	@SetMetadata(AUDIT_PAGE_DENIAL, branchSaveAudit)
	async saveBranch(@Session() session: UserSession, @Req() request?: BranchSetupRequest) {
		await requireBranchAdministrator(request, "branch")
		return implement(v1.einvoiceFunctional.saveBranch).handler(async ({ input }) => {
			await assertDirectBranchSaveAllowed(session.user.id, input)
			return this.service.saveBranch(input, session.user.id)
		})
	}

	@Implement(v1.einvoiceFunctional.sendToBuyer)
	@RequireAnyPage("/accounting/sales-invoice")
	// DLV-2 (P15): a refusal is audited; same 403 (SetMetadata form, as DLV-1).
	@SetMetadata(AUDIT_PAGE_DENIAL, buyerEmailAudit)
	async sendToBuyer(@Session() session: UserSession) {
		return implement(v1.einvoiceFunctional.sendToBuyer).handler(async ({ input }) =>
			this.service.sendToBuyer(input.id, session.user.id)
		)
	}

	@Implement(v1.einvoiceFunctional.buyerDeliveryHistory)
	@RequireAnyPage("/accounting/sales-invoice")
	// DLV-2 (P15): a refusal is audited; same 403 (SetMetadata form, as DLV-1).
	@SetMetadata(AUDIT_PAGE_DENIAL, deliveryHistoryAudit)
	async buyerDeliveryHistory(@Session() session: UserSession) {
		return implement(v1.einvoiceFunctional.buyerDeliveryHistory).handler(async ({ input }) =>
			this.service.buyerDeliveryHistory(input.id, session.user.id)
		)
	}

	@Implement(v1.einvoiceFunctional.createBuyerLink)
	@Header("Cache-Control", "private, no-store")
	@RequireAnyPage("/accounting/sales-invoice")
	// DLV-1 (P15): a refused buyer link (no page grant, or a read-only
	// workspace) is audited; same 403. Exactly `@AuditPageDenial(...)`, applied
	// with SetMetadata because specs load this controller with stubbed imports.
	@SetMetadata(AUDIT_PAGE_DENIAL, buyerLinkAudit)
	async createBuyerLink(@Session() session: UserSession) {
		return implement(v1.einvoiceFunctional.createBuyerLink).handler(async ({ input }) =>
			this.service.createBuyerLink(input.id, session.user.id)
		)
	}

	@Implement(v1.einvoiceFunctional.getBuyerShare)
	@Header("Cache-Control", "private, no-store")
	@RequireAnyPage("/accounting/sales-invoice")
	@SetMetadata(AUDIT_PAGE_DENIAL, buyerShareRevealAudit)
	async getBuyerShare(@Session() session: UserSession) {
		return implement(v1.einvoiceFunctional.getBuyerShare).handler(async ({ input }) =>
			this.service.getBuyerShare(input.id, input.shareId, session.user.id)
		)
	}

	@Implement(v1.einvoiceFunctional.printedInvoiceQr)
	@Header("Cache-Control", "private, no-store")
	@RequireAnyPage("/accounting/sales-invoice")
	@SetMetadata(AUDIT_PAGE_DENIAL, printedInvoiceQrAudit)
	async printedInvoiceQr(@Session() session: UserSession) {
		return implement(v1.einvoiceFunctional.printedInvoiceQr).handler(async ({ input }) =>
			this.service.printedInvoiceQr(input.id, session.user.id)
		)
	}

	@AllowAnonymous()
	@Implement(v1.einvoiceFunctional.publicInvoice)
	async publicInvoice() {
		return implement(v1.einvoiceFunctional.publicInvoice).handler(async ({ input }) =>
			this.service.publicInvoice(input.token, input.metadataOnly)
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
	@SetMetadata(AUDIT_PAGE_DENIAL, offlineReconciliationAudit)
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
	@SetMetadata(AUDIT_PAGE_DENIAL, offlineNoticeAudit)
	async offlineSyncNoticePdf(@Session() session: UserSession) {
		return implement(v1.einvoiceFunctional.offlineSyncNoticePdf).handler(async ({ input }) =>
			this.offlineSerial.noticePdf(input.id, session.user.id)
		)
	}

	@Implement(v1.einvoiceFunctional.downtimeInvoices)
	@RequireAnyPage(...REPORT_PAGES)
	@SetMetadata(AUDIT_PAGE_DENIAL, downtimeReportAudit)
	async downtimeInvoices(@Session() session: UserSession) {
		return implement(v1.einvoiceFunctional.downtimeInvoices).handler(async ({ input }) =>
			this.offlineSerial.downtimeReport(input, session.user.id)
		)
	}

	@Implement(v1.einvoiceFunctional.downtimeInvoiceExport)
	@RequireAnyPage(...REPORT_PAGES)
	@SetMetadata(AUDIT_PAGE_DENIAL, downtimeExportAudit)
	async downtimeInvoiceExport(@Session() session: UserSession) {
		return implement(v1.einvoiceFunctional.downtimeInvoiceExport).handler(async ({ input }) =>
			this.offlineSerial.downtimeExport(input, session.user.id)
		)
	}

	@Implement(v1.einvoiceFunctional.recordDowntimePaperInvoice)
	@RequireAnyPage(...REPORT_PAGES)
	@SetMetadata(AUDIT_PAGE_DENIAL, downtimePaperRecordAudit)
	async recordDowntimePaperInvoice(@Session() session: UserSession) {
		return implement(v1.einvoiceFunctional.recordDowntimePaperInvoice).handler(async ({ input }) =>
			this.offlineSerial.recordPaper(input, session.user.id)
		)
	}
}
