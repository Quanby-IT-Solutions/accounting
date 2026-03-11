import { Module } from "@nestjs/common"

import { WasteMaterialReportsController } from "./waste-material-reports.controller"
import { WasteMaterialReportsService } from "./waste-material-reports.service"

@Module({
	controllers: [WasteMaterialReportsController],
	providers: [WasteMaterialReportsService],
	exports: [WasteMaterialReportsService],
})
export class WasteMaterialReportsModule {}
