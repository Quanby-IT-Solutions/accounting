import { Module } from "@nestjs/common"

import { SupplySupplyStockingPageController } from "./supply-supply-stocking.controller"
import { SupplySupplyStockingPageService } from "./supply-supply-stocking.service"

@Module({
	controllers: [SupplySupplyStockingPageController],
	providers: [SupplySupplyStockingPageService],
	exports: [SupplySupplyStockingPageService],
})
export class SupplySupplyStockingPageModule {}
