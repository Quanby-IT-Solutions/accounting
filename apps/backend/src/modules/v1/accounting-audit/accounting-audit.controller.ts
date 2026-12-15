import { Controller } from "@nestjs/common"
import { Implement } from "@orpc/nest"
import { implement } from "@orpc/server"
import { Session, type UserSession } from "@thallesp/nestjs-better-auth"

import { RequireAnyPage } from "@/common/security/require-any-page"
import { v1 } from "@/config/api-versions.config"

import { AccountingAuditService } from "./accounting-audit.service"

@RequireAnyPage("/accounting/audit-trail")
@Controller()
export class AccountingAuditController {
	constructor(private readonly service: AccountingAuditService) {}

	@Implement(v1.accountingAudit.list)
	async list(@Session() session: UserSession) {
		return implement(v1.accountingAudit.list).handler(({ input }) =>
			this.service.list(input ?? {}, session.user.id)
		)
	}

	@Implement(v1.accountingAudit.get)
	async get(@Session() session: UserSession) {
		return implement(v1.accountingAudit.get).handler(({ input }) =>
			this.service.get(input.id, session.user.id)
		)
	}

	@Implement(v1.accountingAudit.export)
	async export(@Session() session: UserSession) {
		return implement(v1.accountingAudit.export).handler(({ input }) =>
			this.service.export(input, session.user.id)
		)
	}

	@Implement(v1.accountingAudit.recordOutput)
	async recordOutput(@Session() session: UserSession) {
		return implement(v1.accountingAudit.recordOutput).handler(({ input }) =>
			this.service.recordOutput(input, session.user.id)
		)
	}
}
