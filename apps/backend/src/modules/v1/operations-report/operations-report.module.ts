import { Module } from "@nestjs/common"

import { OperationsFilingService } from "./operations-filing.service"
import { OperationsReportController } from "./operations-report.controller"
import { OperationsReportService } from "./operations-report.service"

@Module({
	controllers: [OperationsReportController],
	providers: [OperationsReportService, OperationsFilingService],
})
export class OperationsReportModule {}
