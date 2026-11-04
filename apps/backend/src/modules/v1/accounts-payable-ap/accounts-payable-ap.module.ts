import { Module } from "@nestjs/common"

import { S3Module } from "@/modules/s3/s3.module"
import { AccountingEngineModule } from "@/modules/v1/accounting-engine/accounting-engine.module"

import { AccountsPayableApController } from "./accounts-payable-ap.controller"
import { AccountsPayableService } from "./accounts-payable-ap.service"

@Module({
	imports: [AccountingEngineModule, S3Module],
	controllers: [AccountsPayableApController],
	providers: [AccountsPayableService],
	exports: [AccountsPayableService],
})
export class AccountsPayableApModule {}
