import { Module } from "@nestjs/common"

import { IiruspReportsController } from "./iirusp-reports.controller"
import { IiruspReportsService } from "./iirusp-reports.service"

@Module({
	controllers: [IiruspReportsController],
	providers: [IiruspReportsService],
	exports: [IiruspReportsService],
})
export class IiruspReportsModule {}
