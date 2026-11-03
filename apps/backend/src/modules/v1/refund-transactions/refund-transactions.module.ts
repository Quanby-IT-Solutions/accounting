import { Module } from "@nestjs/common"

import { DocumentArchiveModule } from "@/modules/document-archive/document-archive.module"
import { AccountingEngineModule } from "@/modules/v1/accounting-engine/accounting-engine.module"

import { RefundTransactionsController } from "./refund-transactions.controller"
import { RefundTransactionsService } from "./refund-transactions.service"

@Module({
	imports: [AccountingEngineModule, DocumentArchiveModule],
	controllers: [RefundTransactionsController],
	providers: [RefundTransactionsService],
	exports: [RefundTransactionsService],
})
export class RefundTransactionsModule {}
