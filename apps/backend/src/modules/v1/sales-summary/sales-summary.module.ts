import { Module } from "@nestjs/common"

import { SalesSummaryService } from "./sales-summary.service"

@Module({
	providers: [SalesSummaryService],
	exports: [SalesSummaryService],
})
export class SalesSummaryModule {}
