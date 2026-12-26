import { oc, type EnhancedContractRouter } from "@orpc/contract"

import { accountDeletionContract } from "./account-deletion/account-deletion.contract.js"
import { accountingAuditContract } from "./accounting-audit/accounting-audit.contract.js"
import { applicantOnboardingContract } from "./applicant-onboarding/applicant-onboarding.contract.js"
import { birEisContract } from "./bir-eis/bir-eis.contract.js"
import { branchRequestsContract } from "./branch-requests/branch-requests.contract.js"
import { einvoiceFunctionalContract } from "./einvoice-functional/einvoice-functional.contract.js"
import { healthContract } from "./health/health.contract.js"
import { incidentReportsContract } from "./incident-reports/incident-reports.contract.js"
import { invoiceCreditsContract } from "./invoice-credits/invoice-credits.contract.js"
import { invoiceReportsContract } from "./invoice-reports/invoice-reports.contract.js"
import { mobileAppContract } from "./mobile-app/mobile-app.contract.js"
import { notificationsContract } from "./notifications/notifications.contract.js"
import { offlineAuditTrailContract } from "./offline-audit-trail/offline-audit-trail.contract.js"
import { operationsReportContract } from "./operations-report/operations-report.contract.js"
import { collectionsContract } from "./payments/payments.contract.js"
import { releaseLogContract } from "./release-log/release-log.contract.js"
import { salesInvoicesContract } from "./sales-invoice-official-receipt/sales-invoice-official-receipt.contract.js"
import { securityEventsContract } from "./security-events/security-events.contract.js"
import { systemAdminContract } from "./system-admin/system-admin.contract.js"
import { usersContract } from "./users/users.contract.js"

// Name the feature types explicitly so declaration emit can reference their
// modules instead of expanding every endpoint schema into one oversized type.
type V1FeatureContracts = {
	accountingAudit: typeof accountingAuditContract
	applicantOnboarding: typeof applicantOnboardingContract
	branchRequests: typeof branchRequestsContract
	notifications: typeof notificationsContract
	operationsReport: typeof operationsReportContract
	birEis: typeof birEisContract
	health: typeof healthContract
	incidentReports: typeof incidentReportsContract
	users: typeof usersContract
	securityEvents: typeof securityEventsContract
	salesInvoices: typeof salesInvoicesContract
	einvoiceFunctional: typeof einvoiceFunctionalContract
	invoiceCredits: typeof invoiceCreditsContract
	invoiceReports: typeof invoiceReportsContract
	collections: typeof collectionsContract
	releaseLog: typeof releaseLogContract
	mobileApp: typeof mobileAppContract
	accountDeletion: typeof accountDeletionContract
	offlineAuditTrail: typeof offlineAuditTrailContract
	systemAdmin: typeof systemAdminContract
}

export type V1Contract = EnhancedContractRouter<
	EnhancedContractRouter<V1FeatureContracts, Record<never, never>>,
	Record<never, never>
>

export const v1Contract: V1Contract = oc.prefix("/v1").router(
	oc.router({
		accountingAudit: accountingAuditContract,
		applicantOnboarding: applicantOnboardingContract,
		branchRequests: branchRequestsContract,
		notifications: notificationsContract,
		operationsReport: operationsReportContract,
		birEis: birEisContract,
		health: healthContract,
		incidentReports: incidentReportsContract,
		users: usersContract,
		securityEvents: securityEventsContract,
		salesInvoices: salesInvoicesContract,
		einvoiceFunctional: einvoiceFunctionalContract,
		invoiceCredits: invoiceCreditsContract,
		invoiceReports: invoiceReportsContract,
		collections: collectionsContract,
		releaseLog: releaseLogContract,
		mobileApp: mobileAppContract,
		accountDeletion: accountDeletionContract,
		offlineAuditTrail: offlineAuditTrailContract,
		systemAdmin: systemAdminContract,
	})
)
