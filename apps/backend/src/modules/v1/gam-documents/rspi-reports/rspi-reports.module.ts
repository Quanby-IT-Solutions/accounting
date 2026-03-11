import { Module } from "@nestjs/common"

import { RspiReportsController } from "./rspi-reports.controller"
import { RspiReportsService } from "./rspi-reports.service"

@Module({
	controllers: [RspiReportsController],
	providers: [RspiReportsService],
	exports: [RspiReportsService],
})
export class RspiReportsModule {}
