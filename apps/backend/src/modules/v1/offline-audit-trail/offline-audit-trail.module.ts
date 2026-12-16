import { Module } from "@nestjs/common"

import { OfflineAuditTrailController } from "./offline-audit-trail.controller"
import { OfflineAuditTrailService } from "./offline-audit-trail.service"

@Module({ controllers: [OfflineAuditTrailController], providers: [OfflineAuditTrailService] })
export class OfflineAuditTrailModule {}
