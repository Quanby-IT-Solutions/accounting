import { Module } from "@nestjs/common"

import { SuperadminAuditTrailsPageController } from "./superadmin-audit-trails.controller"
import { SuperadminAuditTrailsPageService } from "./superadmin-audit-trails.service"

@Module({
	controllers: [SuperadminAuditTrailsPageController],
	providers: [SuperadminAuditTrailsPageService],
	exports: [SuperadminAuditTrailsPageService],
})
export class SuperadminAuditTrailsPageModule {}
