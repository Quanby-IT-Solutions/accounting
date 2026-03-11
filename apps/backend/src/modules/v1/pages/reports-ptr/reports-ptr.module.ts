import { Module } from "@nestjs/common"

import { ReportsPtrPageController } from "./reports-ptr.controller"
import { ReportsPtrPageService } from "./reports-ptr.service"

@Module({
	controllers: [ReportsPtrPageController],
	providers: [ReportsPtrPageService],
	exports: [ReportsPtrPageService],
})
export class ReportsPtrPageModule {}
