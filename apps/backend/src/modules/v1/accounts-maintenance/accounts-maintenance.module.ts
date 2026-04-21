import { Module } from "@nestjs/common"

import { DepartmentsModule } from "../departments/departments.module"
import { GeneralLedgerModule } from "../general-ledger/general-ledger.module"
import { AccountsMaintenanceController } from "./accounts-maintenance.controller"
import { AccountsMaintenanceService } from "./accounts-maintenance.service"

@Module({
	imports: [GeneralLedgerModule, DepartmentsModule],
	controllers: [AccountsMaintenanceController],
	providers: [AccountsMaintenanceService],
})
export class AccountsMaintenanceModule {}
