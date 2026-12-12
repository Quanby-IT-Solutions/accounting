import { Controller } from "@nestjs/common"
import { Implement } from "@orpc/nest"
import { implement } from "@orpc/server"
import { Session, type UserSession } from "@thallesp/nestjs-better-auth"

import { withHttpErrors } from "@/common/security/orpc-http-error"
import { PlatformAdministration } from "@/common/security/platform-administration"
import { v1 } from "@/config/api-versions.config"

import { ReconciliationService } from "./reconciliation.service"

@PlatformAdministration()
@Controller()
export class ReconciliationController {
	constructor(private readonly service: ReconciliationService) {}

	@Implement(v1.reconciliationSessions.list)
	async listSessions() {
		return implement(v1.reconciliationSessions.list).handler(async ({ input }) =>
			withHttpErrors(() => this.service.listSessions(input ?? {}))
		)
	}

	@Implement(v1.reconciliationSessions.create)
	async createSession(@Session() session: UserSession) {
		return implement(v1.reconciliationSessions.create).handler(async ({ input }) =>
			withHttpErrors(() => this.service.createSession(input, session.user))
		)
	}

	@Implement(v1.reconciliationSessions.importStatement)
	async importStatement(@Session() session: UserSession) {
		return implement(v1.reconciliationSessions.importStatement).handler(async ({ input }) =>
			withHttpErrors(() => this.service.importStatement(input, session.user))
		)
	}

	@Implement(v1.reconciliationSessions.autoMatch)
	async autoMatch(@Session() session: UserSession) {
		return implement(v1.reconciliationSessions.autoMatch).handler(async ({ input }) =>
			withHttpErrors(() => this.service.autoMatch(input, session.user))
		)
	}

	@Implement(v1.reconciliationSessions.complete)
	async completeSession(@Session() session: UserSession) {
		return implement(v1.reconciliationSessions.complete).handler(async ({ input }) =>
			withHttpErrors(() => this.service.completeSession(input, session.user))
		)
	}

	@Implement(v1.reconciliationSessions.reopen)
	async reopenSession(@Session() session: UserSession) {
		return implement(v1.reconciliationSessions.reopen).handler(async ({ input }) =>
			withHttpErrors(() => this.service.reopenSession(input, session.user))
		)
	}

	@Implement(v1.reconciliationSessions.exportCsv)
	async exportCsv(@Session() session: UserSession) {
		return implement(v1.reconciliationSessions.exportCsv).handler(async ({ input }) =>
			withHttpErrors(() => this.service.exportCsv(input, session.user))
		)
	}

	@Implement(v1.reconciliationSessions.listAuditEvents)
	async listAuditEvents() {
		return implement(v1.reconciliationSessions.listAuditEvents).handler(async ({ input }) =>
			withHttpErrors(() => this.service.listAuditEvents(input))
		)
	}

	@Implement(v1.reconciliationItems.list)
	async listItems() {
		return implement(v1.reconciliationItems.list).handler(async ({ input }) =>
			withHttpErrors(() => this.service.listItems(input ?? {}))
		)
	}

	@Implement(v1.reconciliationItems.manualMatch)
	async manualMatch(@Session() session: UserSession) {
		return implement(v1.reconciliationItems.manualMatch).handler(async ({ input }) =>
			withHttpErrors(() => this.service.manualMatch(input, session.user))
		)
	}

	@Implement(v1.reconciliationItems.unmatch)
	async unmatch(@Session() session: UserSession) {
		return implement(v1.reconciliationItems.unmatch).handler(async ({ input }) =>
			withHttpErrors(() => this.service.unmatch(input, session.user))
		)
	}

	@Implement(v1.reconciliationItems.resolveException)
	async resolveException(@Session() session: UserSession) {
		return implement(v1.reconciliationItems.resolveException).handler(async ({ input }) =>
			withHttpErrors(() => this.service.resolveException(input, session.user))
		)
	}
}
