import { Module } from "@nestjs/common"

import { SupplyPurchaseOrderPageController } from "./supply-purchase-order.controller"
import { SupplyPurchaseOrderPageService } from "./supply-purchase-order.service"

@Module({
	controllers: [SupplyPurchaseOrderPageController],
	providers: [SupplyPurchaseOrderPageService],
	exports: [SupplyPurchaseOrderPageService],
})
export class SupplyPurchaseOrderPageModule {}
