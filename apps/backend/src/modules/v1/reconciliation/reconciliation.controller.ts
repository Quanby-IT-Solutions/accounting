import { Controller } from "@nestjs/common"
import { Implement } from "@orpc/nest"
import { implement } from "@orpc/server"

import { v1 } from "@/config/api-versions.config"

import { ReconciliationService } from "./reconciliation.service"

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

	@Implement(v1.reconciliationSessions.complete)
	async completeSession() {
		return implement(v1.reconciliationSessions.complete).handler(async ({ input }) =>
			this.service.completeSession(input)
		)
	}

	@Implement(v1.reconciliationItems.list)
	async listItems() {
		return implement(v1.reconciliationItems.list).handler(async ({ input }) =>
			this.service.listItems(input ?? {})
		)
	}

	@Implement(v1.reconciliationItems.updateMatchStatus)
	async updateMatchStatus() {
		return implement(v1.reconciliationItems.updateMatchStatus).handler(async ({ input }) =>
			this.service.updateItemMatchStatus(input)
		)
	}
}
