import { Module } from "@nestjs/common"

import { ReportsPrPageController } from "./reports-pr.controller"
import { ReportsPrPageService } from "./reports-pr.service"

@Module({
	controllers: [ReportsPrPageController],
	providers: [ReportsPrPageService],
	exports: [ReportsPrPageService],
})
export class ReportsPrPageModule {}
