import { Module } from "@nestjs/common"

import { ClientWorkspacesModule } from "./client-workspaces/client-workspaces.module"
import { EinvoiceFunctionalModule } from "./einvoice-functional/einvoice-functional.module"
import { HealthModule } from "./health/health.module"
import { InvoiceCreditsModule } from "./invoice-credits/invoice-credits.module"
import { InvoiceReportsModule } from "./invoice-reports/invoice-reports.module"
import { SalesInvoiceOfficialReceiptModule } from "./sales-invoice-official-receipt/sales-invoice-official-receipt.module"
import { SecurityEventsModule } from "./security-events/security-events.module"
import { SetupModule } from "./setup/setup.module"
import { UsersModule } from "./users/users.module"
import { WorkspaceDataModule } from "./workspace-data/workspace-data.module"

@Module({
	imports: [
		WorkspaceDataModule,
		HealthModule,
		ClientWorkspacesModule,
		SecurityEventsModule,
		SetupModule,
		SalesInvoiceOfficialReceiptModule,
		EinvoiceFunctionalModule,
		InvoiceCreditsModule,
		InvoiceReportsModule,
		UsersModule,
	],
})
export class V1Module {}
