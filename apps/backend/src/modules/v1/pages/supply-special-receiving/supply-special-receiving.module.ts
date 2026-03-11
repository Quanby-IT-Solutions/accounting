import { Module } from "@nestjs/common"

import { SupplySpecialReceivingPageController } from "./supply-special-receiving.controller"
import { SupplySpecialReceivingPageService } from "./supply-special-receiving.service"

@Module({
	controllers: [SupplySpecialReceivingPageController],
	providers: [SupplySpecialReceivingPageService],
	exports: [SupplySpecialReceivingPageService],
})
export class SupplySpecialReceivingPageModule {}
