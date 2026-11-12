import { Module } from "@nestjs/common"

import { AccountingEngineController } from "./accounting-engine.controller"
import { AccountingEngineService } from "./accounting-engine.service"
import { CanonicalPostingService } from "./canonical-posting.service"
import { DrizzleCascadeDatabase } from "./cascade-delete.database"
import { CascadeDeleteService } from "./cascade-delete.service"

@Module({
	controllers: [AccountingEngineController],
	providers: [
		AccountingEngineService,
		CanonicalPostingService,
		DrizzleCascadeDatabase,
		CascadeDeleteService,
	],
	exports: [AccountingEngineService, CanonicalPostingService, CascadeDeleteService],
})
export class AccountingEngineModule {}
