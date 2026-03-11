import { Module } from "@nestjs/common"

import { ReportsSpcPageController } from "./reports-spc.controller"
import { ReportsSpcPageService } from "./reports-spc.service"

@Module({
	controllers: [ReportsSpcPageController],
	providers: [ReportsSpcPageService],
	exports: [ReportsSpcPageService],
})
export class ReportsSpcPageModule {}
