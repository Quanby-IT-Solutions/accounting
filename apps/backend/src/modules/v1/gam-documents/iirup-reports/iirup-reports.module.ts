import { Module } from "@nestjs/common"

import { IirupReportsController } from "./iirup-reports.controller"
import { IirupReportsService } from "./iirup-reports.service"

@Module({
	controllers: [IirupReportsController],
	providers: [IirupReportsService],
	exports: [IirupReportsService],
})
export class IirupReportsModule {}
