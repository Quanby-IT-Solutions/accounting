import { Module } from "@nestjs/common"

import { BiAnalyticsController } from "./bi-analytics.controller"
import { BiAnalyticsService } from "./bi-analytics.service"

@Module({
	controllers: [BiAnalyticsController],
	providers: [BiAnalyticsService],
	exports: [BiAnalyticsService],
})
export class BiAnalyticsModule {}
