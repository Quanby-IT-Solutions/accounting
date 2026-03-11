import { Module } from "@nestjs/common"

import { InspectionPurchaseOrderPageController } from "./inspection-purchase-order.controller"
import { InspectionPurchaseOrderPageService } from "./inspection-purchase-order.service"

@Module({
	controllers: [InspectionPurchaseOrderPageController],
	providers: [InspectionPurchaseOrderPageService],
	exports: [InspectionPurchaseOrderPageService],
})
export class InspectionPurchaseOrderPageModule {}
