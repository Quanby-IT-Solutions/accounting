import { Module } from "@nestjs/common"

import { AuditReportsController } from "./audit-reports.controller"
import { AuditReportsService } from "./audit-reports.service"

@Module({
	controllers: [AuditReportsController],
	providers: [AuditReportsService],
	exports: [AuditReportsService],
})
export class AuditReportsModule {}
