import { Module } from "@nestjs/common"

import { SalesInvoiceOfficialReceiptModule } from "@/modules/v1/sales-invoice-official-receipt/sales-invoice-official-receipt.module"

import { BranchWorkspacesController } from "./branch-workspaces.controller"
import { BranchWorkspacesService } from "./branch-workspaces.service"
import { EinvoiceFunctionalController } from "./einvoice-functional.controller"
import { EinvoiceFunctionalService } from "./einvoice-functional.service"
import { OfflineNumberReservationController } from "./offline-number-reservation.controller"
import { OfflineNumberReservationService } from "./offline-number-reservation.service"
import { OfflineSerialService } from "./offline-serial.service"
import { PaperElectronicCopyController } from "./paper-electronic-copy.controller"
import { PaperElectronicCopyService } from "./paper-electronic-copy.service"

@Module({
	imports: [SalesInvoiceOfficialReceiptModule],
	controllers: [
		EinvoiceFunctionalController,
		PaperElectronicCopyController,
		BranchWorkspacesController,
		OfflineNumberReservationController,
	],
	providers: [
		EinvoiceFunctionalService,
		OfflineSerialService,
		OfflineNumberReservationService,
		PaperElectronicCopyService,
		BranchWorkspacesService,
	],
})
export class EinvoiceFunctionalModule {}
