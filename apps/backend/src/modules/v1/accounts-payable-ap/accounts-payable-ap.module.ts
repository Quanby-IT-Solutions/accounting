import { Module } from "@nestjs/common"

import { AccountingEngineModule } from "@/modules/v1/accounting-engine/accounting-engine.module"

import { AccountsPayableApController } from "./accounts-payable-ap.controller"
import { AccountsPayableService } from "./accounts-payable-ap.service"

@Module({
	imports: [AccountingEngineModule],
	controllers: [AccountsPayableApController],
	providers: [AccountsPayableService],
	exports: [AccountsPayableService],
})
export class AccountsPayableApModule {}
