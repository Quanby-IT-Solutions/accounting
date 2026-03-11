import { Module } from "@nestjs/common"

import { SupplyBatchExpiryMonitoringPageController } from "./supply-batch-expiry-monitoring.controller"
import { SupplyBatchExpiryMonitoringPageService } from "./supply-batch-expiry-monitoring.service"

@Module({
	controllers: [SupplyBatchExpiryMonitoringPageController],
	providers: [SupplyBatchExpiryMonitoringPageService],
	exports: [SupplyBatchExpiryMonitoringPageService],
})
export class SupplyBatchExpiryMonitoringPageModule {}
