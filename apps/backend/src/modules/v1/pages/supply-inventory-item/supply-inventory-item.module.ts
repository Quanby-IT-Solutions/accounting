import { Module } from "@nestjs/common"

import { SupplyInventoryItemPageController } from "./supply-inventory-item.controller"
import { SupplyInventoryItemPageService } from "./supply-inventory-item.service"

@Module({
	controllers: [SupplyInventoryItemPageController],
	providers: [SupplyInventoryItemPageService],
	exports: [SupplyInventoryItemPageService],
})
export class SupplyInventoryItemPageModule {}
