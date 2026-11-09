import { Module } from "@nestjs/common"

import { SupportingScheduleService } from "./supporting-schedule.service"
import { TrialBalanceController } from "./trial-balance.controller"
import { TrialBalanceService } from "./trial-balance.service"

@Module({
	controllers: [TrialBalanceController],
	providers: [TrialBalanceService, SupportingScheduleService],
	exports: [TrialBalanceService],
})
export class TrialBalanceModule {}
