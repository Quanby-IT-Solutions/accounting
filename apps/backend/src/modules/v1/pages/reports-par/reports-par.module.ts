import { Module } from "@nestjs/common"

import { ReportsParPageController } from "./reports-par.controller"
import { ReportsParPageService } from "./reports-par.service"

@Module({
	controllers: [ReportsParPageController],
	providers: [ReportsParPageService],
	exports: [ReportsParPageService],
})
export class ReportsParPageModule {}
