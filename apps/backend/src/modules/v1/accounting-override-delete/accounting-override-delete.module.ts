import { Module } from "@nestjs/common"

import { AccountingOverrideDeleteController } from "./accounting-override-delete.controller"
import { AccountingOverrideDeleteService } from "./accounting-override-delete.service"

@Module({
	controllers: [AccountingOverrideDeleteController],
	providers: [AccountingOverrideDeleteService],
})
export class AccountingOverrideDeleteModule {}
