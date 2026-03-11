import { Module } from "@nestjs/common"

import { ReportsIiruspPageController } from "./reports-iirusp.controller"
import { ReportsIiruspPageService } from "./reports-iirusp.service"

@Module({
	controllers: [ReportsIiruspPageController],
	providers: [ReportsIiruspPageService],
	exports: [ReportsIiruspPageService],
})
export class ReportsIiruspPageModule {}
