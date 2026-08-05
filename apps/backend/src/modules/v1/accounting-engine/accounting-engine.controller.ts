import { Controller } from "@nestjs/common"
import { Implement } from "@orpc/nest"
import { implement } from "@orpc/server"
import { Session, type UserSession } from "@thallesp/nestjs-better-auth"

import { v1 } from "@/config/api-versions.config"

import { AccountingEngineService } from "./accounting-engine.service"

@Controller()
export class AccountingEngineController {
	constructor(private readonly service: AccountingEngineService) {}

	@Implement(v1.accountingEngine.list)
	async list(@Session() session: UserSession) {
		return implement(v1.accountingEngine.list).handler(async ({ input }) =>
			this.service.listBatches(input ?? {}, session.user.id)
		)
	}

	@Implement(v1.accountingEngine.get)
	async get(@Session() session: UserSession) {
		return implement(v1.accountingEngine.get).handler(async ({ input }) =>
			this.service.getBatch(input.id, session.user.id)
		)
	}

	@Implement(v1.accountingEngine.generate)
	async generate(@Session() session: UserSession) {
		const actorRole = (session.user as { role?: string }).role
		return implement(v1.accountingEngine.generate).handler(async ({ input }) =>
			this.service.generateBatch(input, session.user.id, actorRole)
		)
	}

	@Implement(v1.accountingEngine.post)
	async post(@Session() session: UserSession) {
		return implement(v1.accountingEngine.post).handler(async ({ input }) =>
			this.service.postBatch(input, session.user.id)
		)
	}

	@Implement(v1.accountingEngine.retry)
	async retry(@Session() session: UserSession) {
		return implement(v1.accountingEngine.retry).handler(async ({ input }) =>
			this.service.retryBatch(input, session.user.id)
		)
	}

	@Implement(v1.accountingEngine.setStatus)
	async setStatus(@Session() session: UserSession) {
		return implement(v1.accountingEngine.setStatus).handler(async ({ input }) =>
			this.service.setBatchStatus(input, session.user.id)
		)
	}

	@Implement(v1.accountingEngine.traceSource)
	async traceSource(@Session() session: UserSession) {
		return implement(v1.accountingEngine.traceSource).handler(async ({ input }) =>
			this.service.traceSource(input, session.user.id)
		)
	}
}
