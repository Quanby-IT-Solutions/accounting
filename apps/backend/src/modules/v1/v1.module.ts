import { Module } from "@nestjs/common"

import { AccountDeletionModule } from "./account-deletion/account-deletion.module"
import { AccountingAuditModule } from "./accounting-audit/accounting-audit.module"
import { ApplicantOnboardingModule } from "./applicant-onboarding/applicant-onboarding.module"
import { BirMonitoringModule } from "./bir-monitoring/bir-monitoring.module"
import { BranchRequestsModule } from "./branch-requests/branch-requests.module"
import { ClientWorkspacesModule } from "./client-workspaces/client-workspaces.module"
import { EinvoiceFunctionalModule } from "./einvoice-functional/einvoice-functional.module"
import { EmailEventsModule } from "./email-events/email-events.module"
import { HealthModule } from "./health/health.module"
import { IncidentReportsModule } from "./incident-reports/incident-reports.module"
import { InvoiceCreditsModule } from "./invoice-credits/invoice-credits.module"
import { InvoiceReportsModule } from "./invoice-reports/invoice-reports.module"
import { MobileAppModule } from "./mobile-app/mobile-app.module"
import { OfflineAuditTrailModule } from "./offline-audit-trail/offline-audit-trail.module"
import { OperationsReportModule } from "./operations-report/operations-report.module"
import { ReleaseLogModule } from "./release-log/release-log.module"
import { SalesInvoiceOfficialReceiptModule } from "./sales-invoice-official-receipt/sales-invoice-official-receipt.module"
import { SecurityEventsModule } from "./security-events/security-events.module"
import { ServiceNoticesModule } from "./service-notices/service-notices.module"
import { SetupModule } from "./setup/setup.module"
import { SupportModule } from "./support/support.module"
import { SystemAdminModule } from "./system-admin/system-admin.module"
import { TaxpayerExportModule } from "./taxpayer-export/taxpayer-export.module"
import { UsersModule } from "./users/users.module"
import { WorkspaceDataModule } from "./workspace-data/workspace-data.module"

@Module({
	imports: [
		ApplicantOnboardingModule,
		BranchRequestsModule,
		WorkspaceDataModule,
		HealthModule,
		BirMonitoringModule,
		IncidentReportsModule,
		OperationsReportModule,
		ServiceNoticesModule,
		ClientWorkspacesModule,
		SecurityEventsModule,
		SetupModule,
		SalesInvoiceOfficialReceiptModule,
		EinvoiceFunctionalModule,
		InvoiceCreditsModule,
		InvoiceReportsModule,
		MobileAppModule,
		OfflineAuditTrailModule,
		ReleaseLogModule,
		SupportModule,
		TaxpayerExportModule,
		UsersModule,
		AccountDeletionModule,
		AccountingAuditModule,
		SystemAdminModule,
		EmailEventsModule,
	],
})
export class V1Module {}
