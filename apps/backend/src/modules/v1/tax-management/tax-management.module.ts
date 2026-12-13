import { Module } from "@nestjs/common"

import { GeneralLedgerModule } from "../general-ledger/general-ledger.module"
import { TaxManagementController } from "./tax-management.controller"
import { TaxManagementService } from "./tax-management.service"

@Module({
	imports: [GeneralLedgerModule],
	controllers: [TaxManagementController],
	providers: [TaxManagementService],
	exports: [TaxManagementService],
})
export class TaxManagementModule {}
