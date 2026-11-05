import { Module } from "@nestjs/common"

import { BiAnalyticsController } from "./bi-analytics.controller"
import { BiAnalyticsService } from "./bi-analytics.service"
import { CompanyBiController } from "./company-bi.controller"
import { CompanyBiService } from "./company-bi.service"

@Module({
	controllers: [BiAnalyticsController, CompanyBiController],
	providers: [BiAnalyticsService, CompanyBiService],
	exports: [BiAnalyticsService],
})
export class BiAnalyticsModule {}
