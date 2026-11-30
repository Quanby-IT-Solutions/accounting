import { Module } from "@nestjs/common"

import { AdjustmentSummaryController } from "./adjustment-summary.controller"
import { AdjustmentSummaryService } from "./adjustment-summary.service"

@Module({
	controllers: [AdjustmentSummaryController],
	providers: [AdjustmentSummaryService],
})
export class AdjustmentSummaryModule {}
