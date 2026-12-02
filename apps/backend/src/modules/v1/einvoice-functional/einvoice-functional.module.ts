import { Module } from "@nestjs/common"

import { SalesInvoiceOfficialReceiptModule } from "@/modules/v1/sales-invoice-official-receipt/sales-invoice-official-receipt.module"

import { EinvoiceFunctionalController } from "./einvoice-functional.controller"
import { EinvoiceFunctionalService } from "./einvoice-functional.service"
import { OfflineSerialService } from "./offline-serial.service"
import { PaperElectronicCopyController } from "./paper-electronic-copy.controller"
import { PaperElectronicCopyService } from "./paper-electronic-copy.service"

@Module({
	imports: [SalesInvoiceOfficialReceiptModule],
	controllers: [EinvoiceFunctionalController, PaperElectronicCopyController],
	providers: [EinvoiceFunctionalService, OfflineSerialService, PaperElectronicCopyService],
})
export class EinvoiceFunctionalModule {}
