import { Module } from "@nestjs/common"

import { EnduserInventoryItemsPageController } from "./enduser-inventory-items.controller"
import { EnduserInventoryItemsPageService } from "./enduser-inventory-items.service"

@Module({
	controllers: [EnduserInventoryItemsPageController],
	providers: [EnduserInventoryItemsPageService],
	exports: [EnduserInventoryItemsPageService],
})
export class EnduserInventoryItemsPageModule {}
