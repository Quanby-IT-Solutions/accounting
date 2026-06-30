import { Module } from "@nestjs/common"

import { OpeningTrialBalanceController } from "./opening-trial-balance.controller"
import { SetupController } from "./setup.controller"
import { SetupService } from "./setup.service"

@Module({
	controllers: [SetupController, OpeningTrialBalanceController],
	providers: [SetupService],
})
export class SetupModule {}
