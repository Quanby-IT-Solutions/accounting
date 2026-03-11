import { Module } from "@nestjs/common"

import { SupplyPickingCriteriaPageController } from "./supply-picking-criteria.controller"
import { SupplyPickingCriteriaPageService } from "./supply-picking-criteria.service"

@Module({
	controllers: [SupplyPickingCriteriaPageController],
	providers: [SupplyPickingCriteriaPageService],
	exports: [SupplyPickingCriteriaPageService],
})
export class SupplyPickingCriteriaPageModule {}
