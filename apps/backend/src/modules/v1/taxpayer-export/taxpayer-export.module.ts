import { Module } from "@nestjs/common"

import { S3Module } from "@/modules/s3/s3.module"

import {
	BirMonitoringExportController,
	TaxpayerExportController,
} from "./taxpayer-export.controller"
import { TaxpayerExportService } from "./taxpayer-export.service"

@Module({
	imports: [S3Module],
	controllers: [TaxpayerExportController, BirMonitoringExportController],
	providers: [TaxpayerExportService],
})
export class TaxpayerExportModule {}
