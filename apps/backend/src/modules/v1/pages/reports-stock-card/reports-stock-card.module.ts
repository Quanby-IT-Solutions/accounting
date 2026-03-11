import { Module } from "@nestjs/common"

import { ReportsStockCardPageController } from "./reports-stock-card.controller"
import { ReportsStockCardPageService } from "./reports-stock-card.service"

@Module({
	controllers: [ReportsStockCardPageController],
	providers: [ReportsStockCardPageService],
	exports: [ReportsStockCardPageService],
})
export class ReportsStockCardPageModule {}
