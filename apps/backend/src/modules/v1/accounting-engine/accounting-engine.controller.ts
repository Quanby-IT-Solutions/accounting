import { Controller } from "@nestjs/common"
import { Implement } from "@orpc/nest"
import { implement } from "@orpc/server"

import { v1 } from "@/config/api-versions.config"

import { AccountingEngineService } from "./accounting-engine.service"

@Controller()
export class AccountingEngineController {
	constructor(private readonly service: AccountingEngineService) {}

	@Implement(v1.accountingEngine.list)
	async list() {
		return implement(v1.accountingEngine.list).handler(async ({ input }) =>
			this.service.listBatches(input ?? {})
		)
	}

	@Implement(v1.accountingEngine.get)
	async get() {
		return implement(v1.accountingEngine.get).handler(async ({ input }) =>
			this.service.getBatch(input.id)
		)
	}

	@Implement(v1.accountingEngine.generate)
	async generate() {
		return implement(v1.accountingEngine.generate).handler(async ({ input }) =>
			this.service.generateBatch(input)
		)
	}

	@Implement(v1.accountingEngine.post)
	async post() {
		return implement(v1.accountingEngine.post).handler(async ({ input }) =>
			this.service.postBatch(input)
		)
	}

	@Implement(v1.accountingEngine.retry)
	async retry() {
		return implement(v1.accountingEngine.retry).handler(async ({ input }) =>
			this.service.retryBatch(input)
		)
	}

	@Implement(v1.accountingEngine.setStatus)
	async setStatus() {
		return implement(v1.accountingEngine.setStatus).handler(async ({ input }) =>
			this.service.setBatchStatus(input)
		)
	}
}
