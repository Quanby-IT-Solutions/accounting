import { Controller } from "@nestjs/common"
import { Implement } from "@orpc/nest"
import { implement } from "@orpc/server"

import { v1 } from "@/config/api-versions.config"

import { BudgetAllocationsService } from "./budget-allocations.service"

@Controller()
export class BudgetAllocationsController {
	constructor(private readonly service: BudgetAllocationsService) {}

	@Implement(v1.budgetAllocations.list)
	async list() {
		return implement(v1.budgetAllocations.list).handler(async ({ input }) => this.service.list(input ?? {}))
	}

	@Implement(v1.budgetAllocations.get)
	async get() {
		return implement(v1.budgetAllocations.get).handler(async ({ input }) => this.service.get(input.id))
	}

	@Implement(v1.budgetAllocations.create)
	async create() {
		return implement(v1.budgetAllocations.create).handler(async ({ input }) => this.service.create(input))
	}

	@Implement(v1.budgetAllocations.update)
	async update() {
		return implement(v1.budgetAllocations.update).handler(async ({ input }) => this.service.update(input))
	}

	@Implement(v1.budgetAllocations.setStatus)
	async setStatus() {
		return implement(v1.budgetAllocations.setStatus).handler(async ({ input }) =>
			this.service.setStatus(input.id, input.status, input.updatedById),
		)
	}

	@Implement(v1.budgetAllocations.delete)
	async remove() {
		return implement(v1.budgetAllocations.delete).handler(async ({ input }) => this.service.remove(input.id))
	}
}
