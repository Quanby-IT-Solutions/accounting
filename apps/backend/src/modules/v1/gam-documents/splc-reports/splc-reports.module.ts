import { Module } from "@nestjs/common"

import { SplcReportsController } from "./splc-reports.controller"
import { SplcReportsService } from "./splc-reports.service"

@Module({
	controllers: [SplcReportsController],
	providers: [SplcReportsService],
	exports: [SplcReportsService],
})
export class SplcReportsModule {}
