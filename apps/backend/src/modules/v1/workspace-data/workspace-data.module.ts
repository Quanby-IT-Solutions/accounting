import { Module } from "@nestjs/common"

import { SalesInvoiceOfficialReceiptModule } from "../sales-invoice-official-receipt/sales-invoice-official-receipt.module"
import { OfflineService } from "./offline"
import { OfflineController } from "./offline.controller"
import { WorkspaceDataController } from "./workspace-data.controller"

@Module({
	imports: [SalesInvoiceOfficialReceiptModule],
	controllers: [WorkspaceDataController, OfflineController],
	providers: [OfflineService],
})
export class WorkspaceDataModule {}
