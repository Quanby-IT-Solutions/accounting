import { Module } from "@nestjs/common"

import { RlsddspReportsController } from "./rlsddsp-reports.controller"
import { RlsddspReportsService } from "./rlsddsp-reports.service"

@Module({
	controllers: [RlsddspReportsController],
	providers: [RlsddspReportsService],
	exports: [RlsddspReportsService],
})
export class RlsddspReportsModule {}
