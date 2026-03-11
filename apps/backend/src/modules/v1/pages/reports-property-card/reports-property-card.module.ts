import { Module } from "@nestjs/common"

import { ReportsPropertyCardPageController } from "./reports-property-card.controller"
import { ReportsPropertyCardPageService } from "./reports-property-card.service"

@Module({
	controllers: [ReportsPropertyCardPageController],
	providers: [ReportsPropertyCardPageService],
	exports: [ReportsPropertyCardPageService],
})
export class ReportsPropertyCardPageModule {}
