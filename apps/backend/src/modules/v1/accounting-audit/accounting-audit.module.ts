import { Module } from "@nestjs/common"

import { AccountingAuditController } from "./accounting-audit.controller"
import { AccountingAuditService } from "./accounting-audit.service"

@Module({ controllers: [AccountingAuditController], providers: [AccountingAuditService] })
export class AccountingAuditModule {}
