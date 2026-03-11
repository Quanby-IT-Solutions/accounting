import { Module } from "@nestjs/common"

import { ReportsWmrPageController } from "./reports-wmr.controller"
import { ReportsWmrPageService } from "./reports-wmr.service"

@Module({
	controllers: [ReportsWmrPageController],
	providers: [ReportsWmrPageService],
	exports: [ReportsWmrPageService],
})
export class ReportsWmrPageModule {}
