import { Module } from "@nestjs/common"

import { ReportsCompileReportsPageController } from "./reports-compile-reports.controller"
import { ReportsCompileReportsPageService } from "./reports-compile-reports.service"

@Module({
	controllers: [ReportsCompileReportsPageController],
	providers: [ReportsCompileReportsPageService],
	exports: [ReportsCompileReportsPageService],
})
export class ReportsCompileReportsPageModule {}
