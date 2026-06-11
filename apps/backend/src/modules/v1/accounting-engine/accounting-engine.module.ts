import { Module } from "@nestjs/common"

import { AccountingEngineController } from "./accounting-engine.controller"
import { AccountingEngineService } from "./accounting-engine.service"

@Module({
	controllers: [AccountingEngineController],
	providers: [AccountingEngineService],
	exports: [AccountingEngineService],
})
export class AccountingEngineModule {}
