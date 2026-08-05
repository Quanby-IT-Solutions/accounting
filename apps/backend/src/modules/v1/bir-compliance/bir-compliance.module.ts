import { Module } from "@nestjs/common"

import { BirComplianceController } from "./bir-compliance.controller"
import { BirComplianceService } from "./bir-compliance.service"

@Module({
	controllers: [BirComplianceController],
	providers: [BirComplianceService],
	exports: [BirComplianceService],
})
export class BirComplianceModule {}
