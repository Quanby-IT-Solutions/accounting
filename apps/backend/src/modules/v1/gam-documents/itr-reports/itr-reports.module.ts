import { Module } from "@nestjs/common"

import { ItrReportsController } from "./itr-reports.controller"
import { ItrReportsService } from "./itr-reports.service"

@Module({
	controllers: [ItrReportsController],
	providers: [ItrReportsService],
	exports: [ItrReportsService],
})
export class ItrReportsModule {}
