import { Module } from "@nestjs/common"

import { PpelcReportsController } from "./ppelc-reports.controller"
import { PpelcReportsService } from "./ppelc-reports.service"

@Module({
	controllers: [PpelcReportsController],
	providers: [PpelcReportsService],
	exports: [PpelcReportsService],
})
export class PpelcReportsModule {}
