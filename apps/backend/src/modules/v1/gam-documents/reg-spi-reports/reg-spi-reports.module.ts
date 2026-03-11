import { Module } from "@nestjs/common"

import { RegSpiReportsController } from "./reg-spi-reports.controller"
import { RegSpiReportsService } from "./reg-spi-reports.service"

@Module({
	controllers: [RegSpiReportsController],
	providers: [RegSpiReportsService],
	exports: [RegSpiReportsService],
})
export class RegSpiReportsModule {}
