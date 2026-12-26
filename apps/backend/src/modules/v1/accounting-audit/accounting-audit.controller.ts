import { Controller, Header } from "@nestjs/common"
import { Implement } from "@orpc/nest"
import { implement } from "@orpc/server"
import { Session, type UserSession } from "@thallesp/nestjs-better-auth"

import { AuditPageDenial } from "@/common/security/audit-page-denial"
import { withHttpErrors } from "@/common/security/orpc-http-error"
import { RequireAnyPage } from "@/common/security/require-any-page"
import { v1 } from "@/config/api-versions.config"

import { AccountingAuditService } from "./accounting-audit.service"

/** RON-364: refusals of the routes the mobile screen calls are audited (P15). */
const listDenial = { module: "accounting_audit", entityName: "Accounting audit trail" }
const outputDenial = { module: "accounting_audit", entityName: "Accounting audit output" }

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

	@Header("Cache-Control", "private, no-store")
	@AuditPageDenial(listDenial)
	@Implement(v1.accountingAudit.page)
	async page(@Session() session: UserSession) {
		return implement(v1.accountingAudit.page).handler(({ input }) =>
			withHttpErrors(() => this.service.page(input, session.user.id))
		)
	}

	@Header("Cache-Control", "private, no-store")
	@AuditPageDenial(listDenial)
	@Implement(v1.accountingAudit.searchPage)
	async searchPage(@Session() session: UserSession) {
		return implement(v1.accountingAudit.searchPage).handler(({ input }) =>
			withHttpErrors(() => this.service.page(input, session.user.id))
		)
	}

	@Implement(v1.accountingAudit.get)
	async get(@Session() session: UserSession) {
		return implement(v1.accountingAudit.get).handler(({ input }) =>
			this.service.get(input.id, session.user.id)
		)
	}

	@AuditPageDenial(outputDenial)
	@Implement(v1.accountingAudit.export)
	async export(@Session() session: UserSession) {
		return implement(v1.accountingAudit.export).handler(({ input }) =>
			this.service.export(input, session.user.id)
		)
	}

	@AuditPageDenial(outputDenial)
	@Implement(v1.accountingAudit.recordOutput)
	async recordOutput(@Session() session: UserSession) {
		return implement(v1.accountingAudit.recordOutput).handler(({ input }) =>
			this.service.recordOutput(input, session.user.id)
		)
	}
}
