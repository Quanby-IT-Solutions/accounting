import { Module } from "@nestjs/common"

import { AccountingEngineModule } from "@/modules/v1/accounting-engine/accounting-engine.module"

import { VoidTransactionsController } from "./void-transactions.controller"
import { VoidTransactionsService } from "./void-transactions.service"

@Module({
	imports: [AccountingEngineModule],
	controllers: [VoidTransactionsController],
	providers: [VoidTransactionsService],
	exports: [VoidTransactionsService],
})
export class VoidTransactionsModule {}
