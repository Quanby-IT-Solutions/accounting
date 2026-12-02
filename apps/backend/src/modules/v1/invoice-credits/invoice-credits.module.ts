import { Module } from "@nestjs/common"

import { DocumentArchiveModule } from "@/modules/document-archive/document-archive.module"

import { AccountingEngineModule } from "../accounting-engine/accounting-engine.module"
import { RefundTransactionsService } from "../refund-transactions/refund-transactions.service"
import { SalesReturnsService } from "../sales-returns/sales-returns.service"
import { InvoiceCreditsController } from "./invoice-credits.controller"
import { InvoiceCreditsService } from "./invoice-credits.service"

@Module({
	imports: [AccountingEngineModule, DocumentArchiveModule],
	controllers: [InvoiceCreditsController],
	providers: [SalesReturnsService, RefundTransactionsService, InvoiceCreditsService],
})
export class InvoiceCreditsModule {}
