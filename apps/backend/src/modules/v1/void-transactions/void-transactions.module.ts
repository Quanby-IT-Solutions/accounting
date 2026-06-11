import { Module } from "@nestjs/common"

import { VoidTransactionsController } from "./void-transactions.controller"
import { VoidTransactionsService } from "./void-transactions.service"

@Module({
	controllers: [VoidTransactionsController],
	providers: [VoidTransactionsService],
	exports: [VoidTransactionsService],
})
export class VoidTransactionsModule {}
