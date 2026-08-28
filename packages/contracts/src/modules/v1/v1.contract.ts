import { oc } from "@orpc/contract"

import { accountingAuditContract } from "./accounting-audit/accounting-audit.contract.js"
import { accountingEngineContract } from "./accounting-engine/accounting-engine.contract.js"
import {
	accountsMaintenanceChartAccountsContract,
	accountsMaintenanceCostCentersContract,
	accountsMaintenanceFiscalYearsContract,
	accountsMaintenanceFundSourcesContract,
} from "./accounts-maintenance/accounts-maintenance.contract.js"
import { accountsPayableContract } from "./accounts-payable-ap/accounts-payable-ap.contract.js"
import { apInvoicesContract } from "./accounts-payable/accounts-payable.contract.js"
import { arInvoicesContract } from "./accounts-receivable/accounts-receivable.contract.js"
import { adjustmentDocumentsContract } from "./adjustment-documents/adjustment-documents.contract.js"
import { approvalSequenceContract } from "./approval-sequence/approval-sequence.contract.js"
import {
	assetAuditTrailContract,
	assetDisposalsContract,
	assetLifecycleEventsContract,
	assetsContract,
} from "./assets/assets.contract.js"
import { auditReportsContract } from "./audit-reports/audit-reports.contract.js"
import {
	biAnnotationsContract,
	biDashboardContract,
	biDashboardWidgetsContract,
	biKpisContract,
} from "./bi-analytics/bi-analytics.contract.js"
import {
	billingCollectionsContract,
	billingRecordsContract,
} from "./billing-collections/billing-collections.contract.js"
import { birFormsContract, birReportsContract } from "./bir-compliance/bir-compliance.contract.js"
import { budgetAllocationsContract } from "./budget-allocations/budget-allocations.contract.js"
import { budgetProposalsContract } from "./budget-proposals/budget-proposals.contract.js"
import { dashboardContract } from "./dashboard/dashboard.contract.js"
import { deliveryReceiptsContract } from "./delivery-receipts/delivery-receipts.contract.js"
import { departmentsContract } from "./departments/departments.contract.js"
import { discountsContract } from "./discounts/discounts.contract.js"
import { documentApprovalsContract } from "./document-approvals/document-approvals.contract.js"
import { eJournalContract } from "./e-journal/e-journal.contract.js"
import { v1Example } from "./examples/v1.example.js"
import { expenditureReportsContract } from "./expenditure-reports/expenditure-reports.contract.js"
import { financeFmsContract } from "./finance-fms/finance-fms.contract.js"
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
import { inspectionPurchaseOrdersContract } from "./inspection-purchase-orders/inspection-purchase-orders.contract.js"
import {
	integrationApiLogsContract,
	integrationConfigsContract,
} from "./integration-capabilities/integration-capabilities.contract.js"
import { inventoryBatchesContract } from "./inventory-batches/inventory-batches.contract.js"
import { itemsContract } from "./items/items.contract.js"
import { itrReportsContract } from "./itr-reports/itr-reports.contract.js"
import { looseleafBooksContract } from "./looseleaf-books/looseleaf-books.contract.js"
import { notificationsContract } from "./notifications/notifications.contract.js"
import { obligationRequestsContract } from "./obligation-requests/obligation-requests.contract.js"
import { paymentsContract } from "./payments/payments.contract.js"
import { ppelcReportsContract } from "./ppelc-reports/ppelc-reports.contract.js"
import { propertyCardsContract } from "./property-cards/property-cards.contract.js"
import { propertyTransferReportsContract } from "./property-transfer-reports/property-transfer-reports.contract.js"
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
import { supplyPurchaseOrdersContract } from "./supply-purchase-orders/supply-purchase-orders.contract.js"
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

/**
 * V1 contract router (versioned paths: /v1/todos, /v1/health, /v1/users)
 * Assembles all v1 feature contracts and applies the /v1 prefix
 */
export const v1Contract = oc.prefix("/v1").router(
	oc.router({
		health: healthContract,
		example: v1Example,
		users: usersContract,
		apInvoices: apInvoicesContract,
		arInvoices: arInvoicesContract,
		assets: assetsContract,
		assetLifecycleEvents: assetLifecycleEventsContract,
		assetDisposals: assetDisposalsContract,
		assetAuditTrail: assetAuditTrailContract,
		accountsMaintenanceChartAccounts: accountsMaintenanceChartAccountsContract,
		accountsMaintenanceCostCenters: accountsMaintenanceCostCentersContract,
		accountsMaintenanceFiscalYears: accountsMaintenanceFiscalYearsContract,
		accountsMaintenanceFundSources: accountsMaintenanceFundSourcesContract,
		biDashboard: biDashboardContract,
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
		xReadings: xReadingsContract,
		zReadings: zReadingsContract,
		accountsPayable: accountsPayableContract,
		departments: departmentsContract,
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
		birReports: birReportsContract,
		birForms: birFormsContract,
		reconciliationSessions: reconciliationSessionsContract,
		reconciliationItems: reconciliationItemsContract,
		treasuryBankAccounts: treasuryBankAccountsContract,
		treasuryBankTransactions: treasuryBankTransactionsContract,
		treasuryCashPosition: treasuryCashPositionContract,
		treasuryReleaseUtilization: treasuryReleaseUtilizationContract,
		financeFms: financeFmsContract,
		inventoryBatches: inventoryBatchesContract,
		integrationConfigs: integrationConfigsContract,
		integrationApiLogs: integrationApiLogsContract,
		suppliers: suppliersContract,
		propertyCards: propertyCardsContract,
		propertyTransferReports: propertyTransferReportsContract,
		purchaseRequests: purchaseRequestsContract,
		obligationRequests: obligationRequestsContract,
		supplyPurchaseOrders: supplyPurchaseOrdersContract,
		inspectionPurchaseOrders: inspectionPurchaseOrdersContract,
		deliveryReceipts: deliveryReceiptsContract,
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

export type V1Contract = typeof v1Contract
