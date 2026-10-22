import { Controller } from "@nestjs/common"
import { Implement } from "@orpc/nest"
import { implement } from "@orpc/server"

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
			this.service.listSessions(input ?? {})
		)
	}

	@Implement(v1.reconciliationSessions.create)
	async createSession() {
		return implement(v1.reconciliationSessions.create).handler(async ({ input }) =>
			this.service.createSession(input)
		)
	}

	@Implement(v1.reconciliationSessions.importStatement)
	async importStatement() {
		return implement(v1.reconciliationSessions.importStatement).handler(async ({ input }) =>
			this.service.importStatement(input)
		)
	}

	@Implement(v1.reconciliationSessions.autoMatch)
	async autoMatch() {
		return implement(v1.reconciliationSessions.autoMatch).handler(async ({ input }) =>
			this.service.autoMatch(input)
		)
	}

	@Implement(v1.reconciliationSessions.complete)
	async completeSession() {
		return implement(v1.reconciliationSessions.complete).handler(async ({ input }) =>
			this.service.completeSession(input)
		)
	}

	@Implement(v1.reconciliationSessions.reopen)
	async reopenSession() {
		return implement(v1.reconciliationSessions.reopen).handler(async ({ input }) =>
			this.service.reopenSession(input)
		)
	}

	@Implement(v1.reconciliationSessions.exportCsv)
	async exportCsv() {
		return implement(v1.reconciliationSessions.exportCsv).handler(async ({ input }) =>
			this.service.exportCsv(input)
		)
	}

	@Implement(v1.reconciliationSessions.listAuditEvents)
	async listAuditEvents() {
		return implement(v1.reconciliationSessions.listAuditEvents).handler(async ({ input }) =>
			this.service.listAuditEvents(input)
		)
	}

	@Implement(v1.reconciliationItems.list)
	async listItems() {
		return implement(v1.reconciliationItems.list).handler(async ({ input }) =>
			this.service.listItems(input ?? {})
		)
	}

	@Implement(v1.reconciliationItems.manualMatch)
	async manualMatch() {
		return implement(v1.reconciliationItems.manualMatch).handler(async ({ input }) =>
			this.service.manualMatch(input)
		)
	}

	@Implement(v1.reconciliationItems.unmatch)
	async unmatch() {
		return implement(v1.reconciliationItems.unmatch).handler(async ({ input }) =>
			this.service.unmatch(input)
		)
	}

	@Implement(v1.reconciliationItems.resolveException)
	async resolveException() {
		return implement(v1.reconciliationItems.resolveException).handler(async ({ input }) =>
			this.service.resolveException(input)
		)
	}
}
