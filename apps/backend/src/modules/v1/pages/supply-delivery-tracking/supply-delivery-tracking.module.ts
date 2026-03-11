import { Module } from "@nestjs/common"

import { SupplyDeliveryTrackingPageController } from "./supply-delivery-tracking.controller"
import { SupplyDeliveryTrackingPageService } from "./supply-delivery-tracking.service"

@Module({
	controllers: [SupplyDeliveryTrackingPageController],
	providers: [SupplyDeliveryTrackingPageService],
	exports: [SupplyDeliveryTrackingPageService],
})
export class SupplyDeliveryTrackingPageModule {}
