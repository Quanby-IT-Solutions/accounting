import { Module } from "@nestjs/common"

import { AccountingEngineModule } from "@/modules/v1/accounting-engine/accounting-engine.module"

import { SalesInvoiceOfficialReceiptController } from "./sales-invoice-official-receipt.controller"
import { SalesInvoiceOfficialReceiptService } from "./sales-invoice-official-receipt.service"

@Module({
	imports: [AccountingEngineModule],
	controllers: [SalesInvoiceOfficialReceiptController],
	providers: [SalesInvoiceOfficialReceiptService],
	exports: [SalesInvoiceOfficialReceiptService],
})
export class SalesInvoiceOfficialReceiptModule {}
