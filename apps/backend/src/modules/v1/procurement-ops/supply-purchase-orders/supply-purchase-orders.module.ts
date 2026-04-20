import { Module } from "@nestjs/common"

import { SupplyPurchaseOrdersController } from "./supply-purchase-orders.controller"
import { SupplyPurchaseOrdersService } from "./supply-purchase-orders.service"

@Module({
	controllers: [SupplyPurchaseOrdersController],
	providers: [SupplyPurchaseOrdersService],
	exports: [SupplyPurchaseOrdersService],
})
export class SupplyPurchaseOrdersModule {}
