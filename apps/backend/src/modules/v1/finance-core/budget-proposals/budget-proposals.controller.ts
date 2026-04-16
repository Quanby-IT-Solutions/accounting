import { Controller } from "@nestjs/common"
import { Implement } from "@orpc/nest"
import { implement } from "@orpc/server"

import { v1 } from "@/config/api-versions.config"

import { BudgetProposalsService } from "./budget-proposals.service"

@Controller()
export class BudgetProposalsController {
	constructor(private readonly service: BudgetProposalsService) {}

	@Implement(v1.budgetProposals.list)
	async list() {
		return implement(v1.budgetProposals.list).handler(async ({ input }) => this.service.list(input ?? {}))
	}

	@Implement(v1.budgetProposals.get)
	async get() {
		return implement(v1.budgetProposals.get).handler(async ({ input }) => this.service.get(input.id))
	}

	@Implement(v1.budgetProposals.create)
	async create() {
		return implement(v1.budgetProposals.create).handler(async ({ input }) => this.service.create(input))
	}

	@Implement(v1.budgetProposals.update)
	async update() {
		return implement(v1.budgetProposals.update).handler(async ({ input }) => this.service.update(input))
	}

	@Implement(v1.budgetProposals.setStatus)
	async setStatus() {
		return implement(v1.budgetProposals.setStatus).handler(async ({ input }) =>
			this.service.setStatus(input.id, input.status, input.updatedById),
		)
	}

	@Implement(v1.budgetProposals.delete)
	async remove() {
		return implement(v1.budgetProposals.delete).handler(async ({ input }) => this.service.remove(input.id))
	}
}
