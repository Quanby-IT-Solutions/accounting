import { Module } from "@nestjs/common"

import { ReportsIcsPageController } from "./reports-ics.controller"
import { ReportsIcsPageService } from "./reports-ics.service"

@Module({
	controllers: [ReportsIcsPageController],
	providers: [ReportsIcsPageService],
	exports: [ReportsIcsPageService],
})
export class ReportsIcsPageModule {}
