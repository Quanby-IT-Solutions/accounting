import { oc, type EnhancedContractRouter } from "@orpc/contract"

import { accountingAuditContract } from "./accounting-audit/accounting-audit.contract.js"
import { accountingEngineContract } from "./accounting-engine/accounting-engine.contract.js"
import { accountsPayableContract } from "./accounts-payable-ap/accounts-payable-ap.contract.js"
import { arInvoicesContract } from "./accounts-receivable/accounts-receivable.contract.js"
import { adjustmentDocumentsContract } from "./adjustment-documents/adjustment-documents.contract.js"
import { adjustmentSummaryContract } from "./adjustment-summary/adjustment-summary.contract.js"
import { approvalSequenceContract } from "./approval-sequence/approval-sequence.contract.js"
import { auditReportsContract } from "./audit-reports/audit-reports.contract.js"
import {
	biAnnotationsContract,
	biDashboardContract,
	biDashboardWidgetsContract,
	biKpisContract,
} from "./bi-analytics/bi-analytics.contract.js"
import { companyBiDashboardContract } from "./bi-analytics/company-bi.contract.js"
import {
	billingCollectionsContract,
	billingRecordsContract,
} from "./billing-collections/billing-collections.contract.js"
import { birFormsContract, birReportsContract } from "./bir-compliance/bir-compliance.contract.js"
import { birEisContract } from "./bir-eis/bir-eis.contract.js"
import { birTechnicalContract } from "./bir-technical/bir-technical.contract.js"
import { budgetAllocationsContract } from "./budget-allocations/budget-allocations.contract.js"
import { budgetProposalsContract } from "./budget-proposals/budget-proposals.contract.js"
import { dashboardContract } from "./dashboard/dashboard.contract.js"
import { discountsContract } from "./discounts/discounts.contract.js"
import { documentApprovalsContract } from "./document-approvals/document-approvals.contract.js"
import { eJournalContract } from "./e-journal/e-journal.contract.js"
import { einvoiceFunctionalContract } from "./einvoice-functional/einvoice-functional.contract.js"
import { expenditureReportsContract } from "./expenditure-reports/expenditure-reports.contract.js"
import { financialStatementsContract } from "./financial-statements/financial-statements.contract.js"
import { fundReleasesContract } from "./fund-releases/fund-releases.contract.js"
import {
	glAccountBalancesContract,
	glChartAccountsContract,
	glCurrenciesContract,
	glJournalEntriesContract,
	glLedgerContract,
	glPeriodsContract,
} from "./general-ledger/general-ledger.contract.js"
import { healthContract } from "./health/health.contract.js"
import { iiruspReportsContract } from "./iirusp-reports/iirusp-reports.contract.js"
import {
	integrationApiLogsContract,
	integrationConfigsContract,
} from "./integration-capabilities/integration-capabilities.contract.js"
import { inventoryBatchesContract } from "./inventory-batches/inventory-batches.contract.js"
import { invoiceCreditsContract } from "./invoice-credits/invoice-credits.contract.js"
import { invoiceReportsContract } from "./invoice-reports/invoice-reports.contract.js"
import { itemsContract } from "./items/items.contract.js"
import { itrReportsContract } from "./itr-reports/itr-reports.contract.js"
import { looseleafBooksContract } from "./looseleaf-books/looseleaf-books.contract.js"
import { notificationsContract } from "./notifications/notifications.contract.js"
import { paymentsContract } from "./payments/payments.contract.js"
import { ppelcReportsContract } from "./ppelc-reports/ppelc-reports.contract.js"
import { propertyCardsContract } from "./property-cards/property-cards.contract.js"
import { purchaseRequestsContract } from "./purchase-requests/purchase-requests.contract.js"
import {
	reconciliationItemsContract,
	reconciliationSessionsContract,
} from "./reconciliation/reconciliation.contract.js"
import { refundTransactionsContract } from "./refund-transactions/refund-transactions.contract.js"
import { regSpiReportsContract } from "./reg-spi-reports/reg-spi-reports.contract.js"
import { revenueCollectionsContract } from "./revenue-collections/revenue-collections.contract.js"
import { rlsddspReportsContract } from "./rlsddsp-reports/rlsddsp-reports.contract.js"
import { rpciReportsContract } from "./rpci-reports/rpci-reports.contract.js"
import { rpcppeReportsContract } from "./rpcppe-reports/rpcppe-reports.contract.js"
import { rpcspReportsContract } from "./rpcsp-reports/rpcsp-reports.contract.js"
import { rrspReportsContract } from "./rrsp-reports/rrsp-reports.contract.js"
import { rspiReportsContract } from "./rspi-reports/rspi-reports.contract.js"
import { salesInvoicesContract } from "./sales-invoice-official-receipt/sales-invoice-official-receipt.contract.js"
import { salesReturnsContract } from "./sales-returns/sales-returns.contract.js"
import { securityEventsContract } from "./security-events/security-events.contract.js"
import { splcReportsContract } from "./splc-reports/splc-reports.contract.js"
import { suppliersContract } from "./suppliers/suppliers.contract.js"
import {
	referenceTableEntriesContract,
	systemConfigEntriesContract,
} from "./system-configurability/system-configurability.contract.js"
import {
	taskManagerAuditEventsContract,
	taskManagerCommentsContract,
	taskManagerTasksContract,
	taskManagerTemplatesContract,
} from "./task-manager/task-manager.contract.js"
import { taxManagementContract } from "./tax-management/tax-management.contract.js"
import {
	treasuryBankAccountsContract,
	treasuryBankTransactionsContract,
	treasuryCashPositionContract,
	treasuryReleaseUtilizationContract,
} from "./treasury/treasury.contract.js"
import { trialBalanceContract } from "./trial-balance/trial-balance.contract.js"
import { usersContract } from "./users/users.contract.js"
import { voidTransactionsContract } from "./void-transactions/void-transactions.contract.js"
import { xReadingsContract } from "./x-readings/x-readings.contract.js"
import { zReadingsContract } from "./z-readings/z-readings.contract.js"

// Name the feature types explicitly so declaration emit can reference their
// modules instead of expanding every endpoint schema into one oversized type.
type V1FeatureContracts = {
	health: typeof healthContract
	users: typeof usersContract
	arInvoices: typeof arInvoicesContract
	biDashboard: typeof biDashboardContract
	companyBiDashboard: typeof companyBiDashboardContract
	biDashboardWidgets: typeof biDashboardWidgetsContract
	biKpis: typeof biKpisContract
	biAnnotations: typeof biAnnotationsContract
	billingRecords: typeof billingRecordsContract
	billingCollections: typeof billingCollectionsContract
	dashboard: typeof dashboardContract
	approvalSequence: typeof approvalSequenceContract
	documentApprovals: typeof documentApprovalsContract
	notifications: typeof notificationsContract
	securityEvents: typeof securityEventsContract
	salesInvoices: typeof salesInvoicesContract
	discounts: typeof discountsContract
	payments: typeof paymentsContract
	voidTransactions: typeof voidTransactionsContract
	refundTransactions: typeof refundTransactionsContract
	salesReturns: typeof salesReturnsContract
	invoiceReports: typeof invoiceReportsContract
	invoiceCredits: typeof invoiceCreditsContract
	xReadings: typeof xReadingsContract
	zReadings: typeof zReadingsContract
	accountsPayable: typeof accountsPayableContract
	items: typeof itemsContract
	budgetProposals: typeof budgetProposalsContract
	budgetAllocations: typeof budgetAllocationsContract
	fundReleases: typeof fundReleasesContract
	revenueCollections: typeof revenueCollectionsContract
	expenditureReports: typeof expenditureReportsContract
	auditReports: typeof auditReportsContract
	glChartAccounts: typeof glChartAccountsContract
	glJournalEntries: typeof glJournalEntriesContract
	glPeriods: typeof glPeriodsContract
	glCurrencies: typeof glCurrenciesContract
	glAccountBalances: typeof glAccountBalancesContract
	glLedger: typeof glLedgerContract
	looseleafBooks: typeof looseleafBooksContract
	eJournal: typeof eJournalContract
	einvoiceFunctional: typeof einvoiceFunctionalContract
	trialBalance: typeof trialBalanceContract
	financialStatements: typeof financialStatementsContract
	taxManagement: typeof taxManagementContract
	taskManagerTasks: typeof taskManagerTasksContract
	taskManagerTemplates: typeof taskManagerTemplatesContract
	taskManagerComments: typeof taskManagerCommentsContract
	taskManagerAuditEvents: typeof taskManagerAuditEventsContract
	accountingEngine: typeof accountingEngineContract
	accountingAudit: typeof accountingAuditContract
	adjustmentDocuments: typeof adjustmentDocumentsContract
	adjustmentSummary: typeof adjustmentSummaryContract
	birReports: typeof birReportsContract
	birEis: typeof birEisContract
	birForms: typeof birFormsContract
	birTechnical: typeof birTechnicalContract
	reconciliationSessions: typeof reconciliationSessionsContract
	reconciliationItems: typeof reconciliationItemsContract
	treasuryBankAccounts: typeof treasuryBankAccountsContract
	treasuryBankTransactions: typeof treasuryBankTransactionsContract
	treasuryCashPosition: typeof treasuryCashPositionContract
	treasuryReleaseUtilization: typeof treasuryReleaseUtilizationContract
	inventoryBatches: typeof inventoryBatchesContract
	integrationConfigs: typeof integrationConfigsContract
	integrationApiLogs: typeof integrationApiLogsContract
	suppliers: typeof suppliersContract
	propertyCards: typeof propertyCardsContract
	purchaseRequests: typeof purchaseRequestsContract
	regSpiReports: typeof regSpiReportsContract
	itrReports: typeof itrReportsContract
	rspiReports: typeof rspiReportsContract
	rpcspReports: typeof rpcspReportsContract
	rlsddspReports: typeof rlsddspReportsContract
	splcReports: typeof splcReportsContract
	iiruspReports: typeof iiruspReportsContract
	rpciReports: typeof rpciReportsContract
	rpcppeReports: typeof rpcppeReportsContract
	systemConfigEntries: typeof systemConfigEntriesContract
	referenceTableEntries: typeof referenceTableEntriesContract
	rrspReports: typeof rrspReportsContract
	ppelcReports: typeof ppelcReportsContract
}

export type V1Contract = EnhancedContractRouter<
	EnhancedContractRouter<V1FeatureContracts, Record<never, never>>,
	Record<never, never>
>

/**
 * V1 contract router for the accounting APIs.
 * Assembles all v1 feature contracts and applies the /v1 prefix
 */
export const v1Contract: V1Contract = oc.prefix("/v1").router(
	oc.router({
		health: healthContract,
		users: usersContract,
		arInvoices: arInvoicesContract,
		biDashboard: biDashboardContract,
		companyBiDashboard: companyBiDashboardContract,
		biDashboardWidgets: biDashboardWidgetsContract,
		biKpis: biKpisContract,
		biAnnotations: biAnnotationsContract,
		billingRecords: billingRecordsContract,
		billingCollections: billingCollectionsContract,
		dashboard: dashboardContract,
		approvalSequence: approvalSequenceContract,
		documentApprovals: documentApprovalsContract,
		notifications: notificationsContract,
		securityEvents: securityEventsContract,
		salesInvoices: salesInvoicesContract,
		discounts: discountsContract,
		payments: paymentsContract,
		voidTransactions: voidTransactionsContract,
		refundTransactions: refundTransactionsContract,
		salesReturns: salesReturnsContract,
		invoiceReports: invoiceReportsContract,
		invoiceCredits: invoiceCreditsContract,
		xReadings: xReadingsContract,
		zReadings: zReadingsContract,
		accountsPayable: accountsPayableContract,
		items: itemsContract,
		budgetProposals: budgetProposalsContract,
		budgetAllocations: budgetAllocationsContract,
		fundReleases: fundReleasesContract,
		revenueCollections: revenueCollectionsContract,
		expenditureReports: expenditureReportsContract,
		auditReports: auditReportsContract,
		glChartAccounts: glChartAccountsContract,
		glJournalEntries: glJournalEntriesContract,
		glPeriods: glPeriodsContract,
		glCurrencies: glCurrenciesContract,
		glAccountBalances: glAccountBalancesContract,
		glLedger: glLedgerContract,
		looseleafBooks: looseleafBooksContract,
		eJournal: eJournalContract,
		einvoiceFunctional: einvoiceFunctionalContract,
		trialBalance: trialBalanceContract,
		financialStatements: financialStatementsContract,
		taxManagement: taxManagementContract,
		taskManagerTasks: taskManagerTasksContract,
		taskManagerTemplates: taskManagerTemplatesContract,
		taskManagerComments: taskManagerCommentsContract,
		taskManagerAuditEvents: taskManagerAuditEventsContract,
		accountingEngine: accountingEngineContract,
		accountingAudit: accountingAuditContract,
		adjustmentDocuments: adjustmentDocumentsContract,
		adjustmentSummary: adjustmentSummaryContract,
		birReports: birReportsContract,
		birEis: birEisContract,
		birForms: birFormsContract,
		birTechnical: birTechnicalContract,
		reconciliationSessions: reconciliationSessionsContract,
		reconciliationItems: reconciliationItemsContract,
		treasuryBankAccounts: treasuryBankAccountsContract,
		treasuryBankTransactions: treasuryBankTransactionsContract,
		treasuryCashPosition: treasuryCashPositionContract,
		treasuryReleaseUtilization: treasuryReleaseUtilizationContract,
		inventoryBatches: inventoryBatchesContract,
		integrationConfigs: integrationConfigsContract,
		integrationApiLogs: integrationApiLogsContract,
		suppliers: suppliersContract,
		propertyCards: propertyCardsContract,
		purchaseRequests: purchaseRequestsContract,
		regSpiReports: regSpiReportsContract,
		itrReports: itrReportsContract,
		rspiReports: rspiReportsContract,
		rpcspReports: rpcspReportsContract,
		rlsddspReports: rlsddspReportsContract,
		splcReports: splcReportsContract,
		iiruspReports: iiruspReportsContract,
		rpciReports: rpciReportsContract,
		rpcppeReports: rpcppeReportsContract,
		systemConfigEntries: systemConfigEntriesContract,
		referenceTableEntries: referenceTableEntriesContract,
		rrspReports: rrspReportsContract,
		ppelcReports: ppelcReportsContract,
	})
)
