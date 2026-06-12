import { Module } from "@nestjs/common"

import { AccountsPayableApController } from "./accounts-payable-ap.controller"
import { AccountsPayableService } from "./accounts-payable-ap.service"

@Module({
	controllers: [AccountsPayableApController],
	providers: [AccountsPayableService],
	exports: [AccountsPayableService],
})
export class AccountsPayableApModule {}
