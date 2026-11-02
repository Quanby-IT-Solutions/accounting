import { Module } from "@nestjs/common"

import { BirComplianceController } from "./bir-compliance.controller"
import { BirComplianceService } from "./bir-compliance.service"
import { BirFilingController } from "./bir-filing.controller"

@Module({
	controllers: [BirComplianceController, BirFilingController],
	providers: [BirComplianceService],
	exports: [BirComplianceService],
})
export class BirComplianceModule {}
