import { Module } from "@nestjs/common"

import { SpcReportsController } from "./spc-reports.controller"
import { SpcReportsService } from "./spc-reports.service"

@Module({
	controllers: [SpcReportsController],
	providers: [SpcReportsService],
	exports: [SpcReportsService],
})
export class SpcReportsModule {}
