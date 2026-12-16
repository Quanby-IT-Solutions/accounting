import { Controller, Header, SetMetadata } from "@nestjs/common"
import { Implement } from "@orpc/nest"
import { implement } from "@orpc/server"
import { Session, type UserSession } from "@thallesp/nestjs-better-auth"

import { AUDIT_PAGE_DENIAL, type PageDenialAudit } from "@/common/security/audit-page-denial"
import { RequireAnyPage } from "@/common/security/require-any-page"
import { v1 } from "@/config/api-versions.config"

import { OfflineIssuedInvoiceService } from "./offline-issued-invoice.service"
import { OfflineNumberReservationService } from "./offline-number-reservation.service"

/** RON-340: the same page grants as creating an invoice. */
const INVOICE_PAGES = [
	"/accounting/sales-invoice",
	"/accounting/sales-invoice-official-receipt",
] as const

const reservationAudit: PageDenialAudit = {
	module: "offline-numbers",
	entityName: "Offline number reservation",
}
const reservationListAudit: PageDenialAudit = {
	module: "offline-numbers",
	entityName: "Offline number reservations",
}

// RON-342: a refused offline-issue sync is audited like the reservation; same 403.
const offlineIssueAudit: PageDenialAudit = {
	module: "offline-numbers",
	entityName: "Offline issued invoice",
}

@Controller()
export class OfflineNumberReservationController {
	constructor(
		private readonly reservations: OfflineNumberReservationService,
		private readonly offlineIssues: OfflineIssuedInvoiceService
	) {}

	@Implement(v1.einvoiceFunctional.syncOfflineIssuedInvoice)
	@Header("Cache-Control", "private, no-store")
	@RequireAnyPage(...INVOICE_PAGES)
	@SetMetadata(AUDIT_PAGE_DENIAL, offlineIssueAudit)
	async syncOfflineIssuedInvoice(@Session() session: UserSession) {
		return implement(v1.einvoiceFunctional.syncOfflineIssuedInvoice).handler(async ({ input }) =>
			this.offlineIssues.sync(input, session.user.id)
		)
	}

	@Implement(v1.einvoiceFunctional.reserveOfflineNumbers)
	@Header("Cache-Control", "private, no-store")
	@RequireAnyPage(...INVOICE_PAGES)
	@SetMetadata(AUDIT_PAGE_DENIAL, reservationAudit)
	async reserveOfflineNumbers(@Session() session: UserSession) {
		return implement(v1.einvoiceFunctional.reserveOfflineNumbers).handler(async ({ input }) =>
			this.reservations.reserve(input, session.user.id)
		)
	}

	@Implement(v1.einvoiceFunctional.offlineNumberReservations)
	@Header("Cache-Control", "private, no-store")
	@RequireAnyPage(...INVOICE_PAGES)
	@SetMetadata(AUDIT_PAGE_DENIAL, reservationListAudit)
	async offlineNumberReservations(@Session() session: UserSession) {
		return implement(v1.einvoiceFunctional.offlineNumberReservations).handler(async ({ input }) =>
			this.reservations.list(input, session.user.id)
		)
	}
}
