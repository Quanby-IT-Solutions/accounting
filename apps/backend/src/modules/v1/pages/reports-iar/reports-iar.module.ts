import { Module } from "@nestjs/common"

import { ReportsIarPageController } from "./reports-iar.controller"
import { ReportsIarPageService } from "./reports-iar.service"

@Module({
	controllers: [ReportsIarPageController],
	providers: [ReportsIarPageService],
	exports: [ReportsIarPageService],
})
export class ReportsIarPageModule {}
