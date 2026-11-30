import { Module } from "@nestjs/common"

import { SalesSummaryModule } from "../sales-summary/sales-summary.module"
import { XReadingsController } from "./x-readings.controller"
import { XReadingsService } from "./x-readings.service"

@Module({
	imports: [SalesSummaryModule],
	controllers: [XReadingsController],
	providers: [XReadingsService],
	exports: [XReadingsService],
})
export class XReadingsModule {}
