import { Module } from "@nestjs/common"

import { RpciReportsController } from "./rpci-reports.controller"
import { RpciReportsService } from "./rpci-reports.service"

@Module({
	controllers: [RpciReportsController],
	providers: [RpciReportsService],
	exports: [RpciReportsService],
})
export class RpciReportsModule {}
