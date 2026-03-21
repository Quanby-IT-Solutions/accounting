import { Module } from "@nestjs/common"

import { SupplyIssuedItemsPageController } from "./supply-issued-items.controller"
import { SupplyIssuedItemsPageService } from "./supply-issued-items.service"

@Module({
	controllers: [SupplyIssuedItemsPageController],
	providers: [SupplyIssuedItemsPageService],
	exports: [SupplyIssuedItemsPageService],
})
export class SupplyIssuedItemsPageModule {}
