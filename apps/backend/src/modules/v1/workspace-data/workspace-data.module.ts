import { Module } from "@nestjs/common"

import { SalesInvoiceOfficialReceiptModule } from "../sales-invoice-official-receipt/sales-invoice-official-receipt.module"
import { AccountingRecordsController } from "./accounting-records.controller"
import { OfflineService } from "./offline"
import { OfflineController } from "./offline.controller"
import { WorkspaceDataController } from "./workspace-data.controller"

@Module({
	imports: [SalesInvoiceOfficialReceiptModule],
	controllers: [WorkspaceDataController, AccountingRecordsController, OfflineController],
	providers: [OfflineService],
})
export class WorkspaceDataModule {}
