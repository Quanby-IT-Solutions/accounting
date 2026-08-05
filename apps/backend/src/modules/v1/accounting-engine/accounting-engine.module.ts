import { Module } from "@nestjs/common"

import { AccountingEngineController } from "./accounting-engine.controller"
import { AccountingEngineService } from "./accounting-engine.service"
import { CanonicalPostingService } from "./canonical-posting.service"

@Module({
	controllers: [AccountingEngineController],
	providers: [AccountingEngineService, CanonicalPostingService],
	exports: [AccountingEngineService, CanonicalPostingService],
})
export class AccountingEngineModule {}
