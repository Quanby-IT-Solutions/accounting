import { oc, type EnhancedContractRouter } from "@orpc/contract"

import { birEisContract } from "./bir-eis/bir-eis.contract.js"
import { einvoiceFunctionalContract } from "./einvoice-functional/einvoice-functional.contract.js"
import { healthContract } from "./health/health.contract.js"
import { invoiceCreditsContract } from "./invoice-credits/invoice-credits.contract.js"
import { invoiceReportsContract } from "./invoice-reports/invoice-reports.contract.js"
import { notificationsContract } from "./notifications/notifications.contract.js"
import { salesInvoicesContract } from "./sales-invoice-official-receipt/sales-invoice-official-receipt.contract.js"
import { securityEventsContract } from "./security-events/security-events.contract.js"
import { usersContract } from "./users/users.contract.js"

// Name the feature types explicitly so declaration emit can reference their
// modules instead of expanding every endpoint schema into one oversized type.
type V1FeatureContracts = {
	notifications: typeof notificationsContract
	birEis: typeof birEisContract
	health: typeof healthContract
	users: typeof usersContract
	securityEvents: typeof securityEventsContract
	salesInvoices: typeof salesInvoicesContract
	einvoiceFunctional: typeof einvoiceFunctionalContract
	invoiceCredits: typeof invoiceCreditsContract
	invoiceReports: typeof invoiceReportsContract
}

export type V1Contract = EnhancedContractRouter<
	EnhancedContractRouter<V1FeatureContracts, Record<never, never>>,
	Record<never, never>
>

export const v1Contract: V1Contract = oc.prefix("/v1").router(
	oc.router({
		notifications: notificationsContract,
		birEis: birEisContract,
		health: healthContract,
		users: usersContract,
		securityEvents: securityEventsContract,
		salesInvoices: salesInvoicesContract,
		einvoiceFunctional: einvoiceFunctionalContract,
		invoiceCredits: invoiceCreditsContract,
		invoiceReports: invoiceReportsContract,
	})
)
