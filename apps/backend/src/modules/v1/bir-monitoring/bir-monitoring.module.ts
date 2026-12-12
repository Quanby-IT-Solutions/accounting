import { Module } from "@nestjs/common"

import { DocumentArchiveModule } from "../../document-archive/document-archive.module"
import { BirMonitoringFilingController } from "./bir-monitoring-filing.controller"
import { BirMonitoringFilingService } from "./bir-monitoring-filing.service"
import { BirMonitoringController } from "./bir-monitoring.controller"
import { BirMonitoringService } from "./bir-monitoring.service"

@Module({
	imports: [DocumentArchiveModule],
	controllers: [BirMonitoringController, BirMonitoringFilingController],
	providers: [BirMonitoringService, BirMonitoringFilingService],
})
export class BirMonitoringModule {}
