import { Module } from "@nestjs/common"

import { ReportsIirupPageController } from "./reports-iirup.controller"
import { ReportsIirupPageService } from "./reports-iirup.service"

@Module({
	controllers: [ReportsIirupPageController],
	providers: [ReportsIirupPageService],
	exports: [ReportsIirupPageService],
})
export class ReportsIirupPageModule {}
