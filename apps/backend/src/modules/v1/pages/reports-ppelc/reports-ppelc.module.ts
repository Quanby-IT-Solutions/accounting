import { Module } from "@nestjs/common"

import { ReportsPpelcPageController } from "./reports-ppelc.controller"
import { ReportsPpelcPageService } from "./reports-ppelc.service"

@Module({
	controllers: [ReportsPpelcPageController],
	providers: [ReportsPpelcPageService],
	exports: [ReportsPpelcPageService],
})
export class ReportsPpelcPageModule {}
