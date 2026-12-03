import { Module } from "@nestjs/common"

import { SalesInvoiceOfficialReceiptModule } from "@/modules/v1/sales-invoice-official-receipt/sales-invoice-official-receipt.module"

import { BranchWorkspacesController } from "./branch-workspaces.controller"
import { BranchWorkspacesService } from "./branch-workspaces.service"
import { EinvoiceFunctionalController } from "./einvoice-functional.controller"
import { EinvoiceFunctionalService } from "./einvoice-functional.service"
import { OfflineSerialService } from "./offline-serial.service"
import { PaperElectronicCopyController } from "./paper-electronic-copy.controller"
import { PaperElectronicCopyService } from "./paper-electronic-copy.service"

@Module({
	imports: [SalesInvoiceOfficialReceiptModule],
	controllers: [
		EinvoiceFunctionalController,
		PaperElectronicCopyController,
		BranchWorkspacesController,
	],
	providers: [
		EinvoiceFunctionalService,
		OfflineSerialService,
		PaperElectronicCopyService,
		BranchWorkspacesService,
	],
})
export class EinvoiceFunctionalModule {}
