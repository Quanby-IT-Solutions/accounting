import { Module } from "@nestjs/common"

import { BirComplianceController } from "./bir-compliance.controller"
import { BirComplianceService } from "./bir-compliance.service"
import { BirFilingController } from "./bir-filing.controller"
import { FinalWithholdingService } from "./final-withholding.service"
import { QuarterlyWithholdingService } from "./quarterly-withholding.service"

@Module({
	controllers: [BirComplianceController, BirFilingController],
	providers: [BirComplianceService, FinalWithholdingService, QuarterlyWithholdingService],
	exports: [BirComplianceService],
})
export class BirComplianceModule {}
