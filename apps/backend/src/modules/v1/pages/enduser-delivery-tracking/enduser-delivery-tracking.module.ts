import { Module } from "@nestjs/common"

import { EnduserDeliveryTrackingPageController } from "./enduser-delivery-tracking.controller"
import { EnduserDeliveryTrackingPageService } from "./enduser-delivery-tracking.service"

@Module({
	controllers: [EnduserDeliveryTrackingPageController],
	providers: [EnduserDeliveryTrackingPageService],
	exports: [EnduserDeliveryTrackingPageService],
})
export class EnduserDeliveryTrackingPageModule {}
