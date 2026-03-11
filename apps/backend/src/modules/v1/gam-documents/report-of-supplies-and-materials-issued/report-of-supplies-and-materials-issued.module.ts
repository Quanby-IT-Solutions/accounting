import { Module } from "@nestjs/common"

import { ReportOfSuppliesAndMaterialsIssuedController } from "./report-of-supplies-and-materials-issued.controller"
import { ReportOfSuppliesAndMaterialsIssuedService } from "./report-of-supplies-and-materials-issued.service"

@Module({
	controllers: [ReportOfSuppliesAndMaterialsIssuedController],
	providers: [ReportOfSuppliesAndMaterialsIssuedService],
	exports: [ReportOfSuppliesAndMaterialsIssuedService],
})
export class ReportOfSuppliesAndMaterialsIssuedModule {}
