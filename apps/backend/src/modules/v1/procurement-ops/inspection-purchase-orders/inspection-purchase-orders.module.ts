import { Module } from "@nestjs/common"

import { InspectionPurchaseOrdersController } from "./inspection-purchase-orders.controller"
import { InspectionPurchaseOrdersService } from "./inspection-purchase-orders.service"

@Module({
	controllers: [InspectionPurchaseOrdersController],
	providers: [InspectionPurchaseOrdersService],
	exports: [InspectionPurchaseOrdersService],
})
export class InspectionPurchaseOrdersModule {}
