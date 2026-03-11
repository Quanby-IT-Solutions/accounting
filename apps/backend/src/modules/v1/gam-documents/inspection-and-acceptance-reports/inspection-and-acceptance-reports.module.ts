import { Module } from "@nestjs/common"

import { InspectionAndAcceptanceReportsController } from "./inspection-and-acceptance-reports.controller"
import { InspectionAndAcceptanceReportsService } from "./inspection-and-acceptance-reports.service"

@Module({
	controllers: [InspectionAndAcceptanceReportsController],
	providers: [InspectionAndAcceptanceReportsService],
	exports: [InspectionAndAcceptanceReportsService],
})
export class InspectionAndAcceptanceReportsModule {}
