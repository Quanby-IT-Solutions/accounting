import { Module } from "@nestjs/common"

import { ReportsItrPageController } from "./reports-itr.controller"
import { ReportsItrPageService } from "./reports-itr.service"

@Module({
	controllers: [ReportsItrPageController],
	providers: [ReportsItrPageService],
	exports: [ReportsItrPageService],
})
export class ReportsItrPageModule {}
