import { Module } from "@nestjs/common"

import { SupplyDeliveryReceiptsPageController } from "./supply-delivery-receipts.controller"
import { SupplyDeliveryReceiptsPageService } from "./supply-delivery-receipts.service"

@Module({
	controllers: [SupplyDeliveryReceiptsPageController],
	providers: [SupplyDeliveryReceiptsPageService],
	exports: [SupplyDeliveryReceiptsPageService],
})
export class SupplyDeliveryReceiptsPageModule {}
