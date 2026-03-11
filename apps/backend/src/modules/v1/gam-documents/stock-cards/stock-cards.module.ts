import { Module } from "@nestjs/common"

import { StockCardsController } from "./stock-cards.controller"
import { StockCardsService } from "./stock-cards.service"

@Module({
	controllers: [StockCardsController],
	providers: [StockCardsService],
	exports: [StockCardsService],
})
export class StockCardsModule {}
