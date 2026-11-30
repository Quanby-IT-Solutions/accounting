import { Module } from "@nestjs/common"

import { SalesInvoiceOfficialReceiptModule } from "@/modules/v1/sales-invoice-official-receipt/sales-invoice-official-receipt.module"

import { EinvoiceFunctionalController } from "./einvoice-functional.controller"
import { EinvoiceFunctionalService } from "./einvoice-functional.service"
import { OfflineSerialService } from "./offline-serial.service"

@Module({
	imports: [SalesInvoiceOfficialReceiptModule],
	controllers: [EinvoiceFunctionalController],
	providers: [EinvoiceFunctionalService, OfflineSerialService],
})
export class EinvoiceFunctionalModule {}
