import { Module } from "@nestjs/common"

import { RrspReportsController } from "./rrsp-reports.controller"
import { RrspReportsService } from "./rrsp-reports.service"

@Module({
	controllers: [RrspReportsController],
	providers: [RrspReportsService],
	exports: [RrspReportsService],
})
export class RrspReportsModule {}
