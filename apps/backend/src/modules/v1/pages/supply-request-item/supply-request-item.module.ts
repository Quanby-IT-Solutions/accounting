import { Module } from "@nestjs/common"

import { SupplyRequestItemPageController } from "./supply-request-item.controller"
import { SupplyRequestItemPageService } from "./supply-request-item.service"

@Module({
	controllers: [SupplyRequestItemPageController],
	providers: [SupplyRequestItemPageService],
	exports: [SupplyRequestItemPageService],
})
export class SupplyRequestItemPageModule {}
