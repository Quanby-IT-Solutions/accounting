import { Module } from "@nestjs/common"

import { PropertyTransferReportsController } from "./property-transfer-reports.controller"
import { PropertyTransferReportsService } from "./property-transfer-reports.service"

@Module({
	controllers: [PropertyTransferReportsController],
	providers: [PropertyTransferReportsService],
	exports: [PropertyTransferReportsService],
})
export class PropertyTransferReportsModule {}
