import { Module } from "@nestjs/common"

import { AccountingEngineModule } from "./accounting-engine/accounting-engine.module"
import { AccountsMaintenanceModule } from "./accounts-maintenance/accounts-maintenance.module"
import { AccountsPayableModule } from "./accounts-payable/accounts-payable.module"
import { AccountsReceivableModule } from "./accounts-receivable/accounts-receivable.module"
import { ApprovalSequenceModule } from "./approval-sequence/approval-sequence.module"
import { AssetAccountabilityModule } from "./asset-accountability/asset-accountability.module"
import { BiAnalyticsModule } from "./bi-analytics/bi-analytics.module"
import { BillingCollectionsModule } from "./billing-collections/billing-collections.module"
import { DashboardSnapshotModule } from "./dashboard-snapshot/dashboard-snapshot.module"
import { DepartmentsModule } from "./departments/departments.module"
import { DiscountsModule } from "./discounts/discounts.module"
import { DocumentApprovalsModule } from "./document-approvals/document-approvals.module"
import { ExamplesModule } from "./examples/examples.module"
import { FinanceCoreModule } from "./finance-core/finance-core.module"
import { FinancialStatementsModule } from "./financial-statements/financial-statements.module"
import { GamDocumentsModule } from "./gam-documents/gam-documents.module"
import { GamStateModule } from "./gam-state/gam-state.module"
import { GeneralLedgerModule } from "./general-ledger/general-ledger.module"
import { HealthModule } from "./health/health.module"
import { IntegrationCapabilitiesModule } from "./integration-capabilities/integration-capabilities.module"
import { InventoryBatchesModule } from "./inventory-batches/inventory-batches.module"
import { ItemsModule } from "./items/items.module"
import { NotificationsModule } from "./notifications/notifications.module"
import { PaymentsModule } from "./payments/payments.module"
import { PagesModule } from "./pages/pages.module"
import { ProcurementOpsModule } from "./procurement-ops/procurement-ops.module"
import { RefundTransactionsModule } from "./refund-transactions/refund-transactions.module"
import { ReconciliationModule } from "./reconciliation/reconciliation.module"
import { SalesReturnsModule } from "./sales-returns/sales-returns.module"
import { SalesInvoiceOfficialReceiptModule } from "./sales-invoice-official-receipt/sales-invoice-official-receipt.module"
import { SecurityEventsModule } from "./security-events/security-events.module"
import { SuppliersModule } from "./suppliers/suppliers.module"
import { SystemConfigurabilityModule } from "./system-configurability/system-configurability.module"
import { TaxManagementModule } from "./tax-management/tax-management.module"
import { TaskManagerModule } from "./task-manager/task-manager.module"
import { TreasuryModule } from "./treasury/treasury.module"
import { TrialBalanceModule } from "./trial-balance/trial-balance.module"
import { UsersModule } from "./users/users.module"
import { VoidTransactionsModule } from "./void-transactions/void-transactions.module"
import { XReadingsModule } from "./x-readings/x-readings.module"
import { ZReadingsModule } from "./z-readings/z-readings.module"
import { AccountsPayableApModule } from "./accounts-payable-ap/accounts-payable-ap.module"

@Module({
	imports: [
		ExamplesModule,
		HealthModule,
		UsersModule,
		AccountingEngineModule,
		AccountsMaintenanceModule,
		AssetAccountabilityModule,
		DepartmentsModule,
		ItemsModule,
		AccountsPayableModule,
		AccountsReceivableModule,
		BiAnalyticsModule,
		BillingCollectionsModule,
		FinanceCoreModule,
		GeneralLedgerModule,
		GamStateModule,
		GamDocumentsModule,
		PagesModule,
		ProcurementOpsModule,
		InventoryBatchesModule,
		ApprovalSequenceModule,
		DocumentApprovalsModule,
		DashboardSnapshotModule,
		NotificationsModule,
		PaymentsModule,
		VoidTransactionsModule,
		RefundTransactionsModule,
		SalesReturnsModule,
		XReadingsModule,
		ZReadingsModule,
		AccountsPayableApModule,
		SecurityEventsModule,
		SalesInvoiceOfficialReceiptModule,
		DiscountsModule,
		SuppliersModule,
		SystemConfigurabilityModule,
		TaxManagementModule,
		ReconciliationModule,
		IntegrationCapabilitiesModule,
		TreasuryModule,
		TrialBalanceModule,
		FinancialStatementsModule,
		TaskManagerModule,
	],
})
export class V1Module {}
