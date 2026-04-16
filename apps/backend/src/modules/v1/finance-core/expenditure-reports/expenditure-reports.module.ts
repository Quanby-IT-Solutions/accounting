import { Module } from "@nestjs/common"

import { ExpenditureReportsController } from "./expenditure-reports.controller"
import { ExpenditureReportsService } from "./expenditure-reports.service"

@Module({
	controllers: [ExpenditureReportsController],
	providers: [ExpenditureReportsService],
	exports: [ExpenditureReportsService],
})
export class ExpenditureReportsModule {}
