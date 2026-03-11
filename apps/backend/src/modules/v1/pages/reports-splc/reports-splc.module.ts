import { Module } from "@nestjs/common"

import { ReportsSplcPageController } from "./reports-splc.controller"
import { ReportsSplcPageService } from "./reports-splc.service"

@Module({
	controllers: [ReportsSplcPageController],
	providers: [ReportsSplcPageService],
	exports: [ReportsSplcPageService],
})
export class ReportsSplcPageModule {}
