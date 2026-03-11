import { Module } from "@nestjs/common"

import { EnduserPurchaseOrderPageController } from "./enduser-purchase-order.controller"
import { EnduserPurchaseOrderPageService } from "./enduser-purchase-order.service"

@Module({
	controllers: [EnduserPurchaseOrderPageController],
	providers: [EnduserPurchaseOrderPageService],
	exports: [EnduserPurchaseOrderPageService],
})
export class EnduserPurchaseOrderPageModule {}
