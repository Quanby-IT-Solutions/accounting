import { Module } from "@nestjs/common"

import { AccountingAuditModule } from "./accounting-audit/accounting-audit.module"
import { AccountingEngineModule } from "./accounting-engine/accounting-engine.module"
import { AccountingOverrideDeleteModule } from "./accounting-override-delete/accounting-override-delete.module"
import { AccountsPayableApModule } from "./accounts-payable-ap/accounts-payable-ap.module"
import { AccountsReceivableModule } from "./accounts-receivable/accounts-receivable.module"
import { AdjustmentDocumentsModule } from "./adjustment-documents/adjustment-documents.module"
import { AdjustmentSummaryModule } from "./adjustment-summary/adjustment-summary.module"
import { BiAnalyticsModule } from "./bi-analytics/bi-analytics.module"
import { BillingCollectionsModule } from "./billing-collections/billing-collections.module"
import { BirComplianceModule } from "./bir-compliance/bir-compliance.module"
import { BirTechnicalModule } from "./bir-technical/bir-technical.module"
import { ClientWorkspacesModule } from "./client-workspaces/client-workspaces.module"
import { DiscountsModule } from "./discounts/discounts.module"
import { EJournalModule } from "./e-journal/e-journal.module"
import { EinvoiceFunctionalModule } from "./einvoice-functional/einvoice-functional.module"
import { FinancialStatementsModule } from "./financial-statements/financial-statements.module"
import { GamStateModule } from "./gam-state/gam-state.module"
import { GeneralLedgerModule } from "./general-ledger/general-ledger.module"
import { HealthModule } from "./health/health.module"
import { LooseleafBooksModule } from "./looseleaf-books/looseleaf-books.module"
import { NotificationsModule } from "./notifications/notifications.module"
import { PaymentsModule } from "./payments/payments.module"
import { PayrollModule } from "./payroll/payroll.module"
import { PropertyEquipmentModule } from "./property-equipment/property-equipment.module"
import { ReconciliationModule } from "./reconciliation/reconciliation.module"
import { RefundTransactionsModule } from "./refund-transactions/refund-transactions.module"
import { SalesInvoiceOfficialReceiptModule } from "./sales-invoice-official-receipt/sales-invoice-official-receipt.module"
import { SalesReturnsModule } from "./sales-returns/sales-returns.module"
import { SecurityEventsModule } from "./security-events/security-events.module"
import { SetupModule } from "./setup/setup.module"
import { SuppliersModule } from "./suppliers/suppliers.module"
import { TaskManagerModule } from "./task-manager/task-manager.module"
import { TaxManagementModule } from "./tax-management/tax-management.module"
import { TreasuryModule } from "./treasury/treasury.module"
import { TrialBalanceModule } from "./trial-balance/trial-balance.module"
import { UsersModule } from "./users/users.module"
import { VoidTransactionsModule } from "./void-transactions/void-transactions.module"
import { WorkspaceDataModule } from "./workspace-data/workspace-data.module"
import { XReadingsModule } from "./x-readings/x-readings.module"
import { ZReadingsModule } from "./z-readings/z-readings.module"

@Module({
	imports: [
		WorkspaceDataModule,
		HealthModule,
		AccountingAuditModule,
		AccountingEngineModule,
		AccountingOverrideDeleteModule,
		AdjustmentDocumentsModule,
		AdjustmentSummaryModule,
		AccountsReceivableModule,
		BiAnalyticsModule,
		BirComplianceModule,
		BirTechnicalModule,
		BillingCollectionsModule,
		ClientWorkspacesModule,
		GeneralLedgerModule,
		LooseleafBooksModule,
		GamStateModule,
		NotificationsModule,
		PaymentsModule,
		PayrollModule,
		PropertyEquipmentModule,
		VoidTransactionsModule,
		RefundTransactionsModule,
		SalesReturnsModule,
		XReadingsModule,
		ZReadingsModule,
		AccountsPayableApModule,
		SecurityEventsModule,
		SetupModule,
		SalesInvoiceOfficialReceiptModule,
		SuppliersModule,
		DiscountsModule,
		EJournalModule,
		EinvoiceFunctionalModule,
		TaxManagementModule,
		TaskManagerModule,
		ReconciliationModule,
		TreasuryModule,
		TrialBalanceModule,
		FinancialStatementsModule,
		UsersModule,
	],
})
export class V1Module {}
