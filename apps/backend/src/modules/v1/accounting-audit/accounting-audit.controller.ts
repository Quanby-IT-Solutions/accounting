import { Controller } from "@nestjs/common"
import { Implement } from "@orpc/nest"
import { implement } from "@orpc/server"
import { Session, type UserSession } from "@thallesp/nestjs-better-auth"

import { v1 } from "@/config/api-versions.config"

import { AccountingAuditService } from "./accounting-audit.service"

@Controller()
export class AccountingAuditController {
	constructor(private readonly service: AccountingAuditService) {}

	@Implement(v1.accountingAudit.list)
	async list(@Session() session: UserSession) {
		return implement(v1.accountingAudit.list).handler(({ input }) =>
			this.service.list(input ?? {}, session.user.id)
		)
	}
}
