import { Module } from "@nestjs/common"

import { RefundTransactionsController } from "./refund-transactions.controller"
import { RefundTransactionsService } from "./refund-transactions.service"

@Module({
	controllers: [RefundTransactionsController],
	providers: [RefundTransactionsService],
	exports: [RefundTransactionsService],
})
export class RefundTransactionsModule {}
