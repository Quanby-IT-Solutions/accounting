import { Module } from "@nestjs/common"

import { SalesSummaryModule } from "../sales-summary/sales-summary.module"
import { ZReadingsController } from "./z-readings.controller"
import { ZReadingsService } from "./z-readings.service"

@Module({
	imports: [SalesSummaryModule],
	controllers: [ZReadingsController],
	providers: [ZReadingsService],
	exports: [ZReadingsService],
})
export class ZReadingsModule {}
