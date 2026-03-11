import { Module } from "@nestjs/common"

import { RlsddpReportsController } from "./rlsddp-reports.controller"
import { RlsddpReportsService } from "./rlsddp-reports.service"

@Module({
	controllers: [RlsddpReportsController],
	providers: [RlsddpReportsService],
	exports: [RlsddpReportsService],
})
export class RlsddpReportsModule {}
