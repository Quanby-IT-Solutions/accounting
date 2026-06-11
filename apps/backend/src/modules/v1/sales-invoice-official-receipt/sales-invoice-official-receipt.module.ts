import { Module } from "@nestjs/common"

import { SalesInvoiceOfficialReceiptController } from "./sales-invoice-official-receipt.controller"
import { SalesInvoiceOfficialReceiptService } from "./sales-invoice-official-receipt.service"

@Module({
	controllers: [SalesInvoiceOfficialReceiptController],
	providers: [SalesInvoiceOfficialReceiptService],
	exports: [SalesInvoiceOfficialReceiptService],
})
export class SalesInvoiceOfficialReceiptModule {}
