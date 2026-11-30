import { Module } from "@nestjs/common"

import { DocumentArchiveModule } from "@/modules/document-archive/document-archive.module"
import { AccountingEngineModule } from "@/modules/v1/accounting-engine/accounting-engine.module"
import { PaymentsModule } from "@/modules/v1/payments/payments.module"

import { VoidTransactionsController } from "./void-transactions.controller"
import { VoidTransactionsService } from "./void-transactions.service"

@Module({
	imports: [AccountingEngineModule, DocumentArchiveModule, PaymentsModule],
	controllers: [VoidTransactionsController],
	providers: [VoidTransactionsService],
	exports: [VoidTransactionsService],
})
export class VoidTransactionsModule {}
