import { Controller } from "@nestjs/common"
import { Implement } from "@orpc/nest"
import { implement } from "@orpc/server"

import { v1 } from "@/config/api-versions.config"

import { FinanceFmsPageService } from "./finance-fms.service"

@Controller()
export class FinanceFmsPageController {
	constructor(private readonly service: FinanceFmsPageService) {}

	@Implement(v1.financeFms.list)
	async list() {
		return implement(v1.financeFms.list).handler(async ({ input }) => {
			return this.service.list(input ?? {})
		})
	}

	@Implement(v1.financeFms.get)
	async get() {
		return implement(v1.financeFms.get).handler(async ({ input }) => {
			return this.service.get(input.id)
		})
	}

	@Implement(v1.financeFms.create)
	async create() {
		return implement(v1.financeFms.create).handler(async ({ input }) => {
			return this.service.create(input)
		})
	}

	@Implement(v1.financeFms.update)
	async update() {
		return implement(v1.financeFms.update).handler(async ({ input }) => {
			return this.service.update(input)
		})
	}

	@Implement(v1.financeFms.setStatus)
	async setStatus() {
		return implement(v1.financeFms.setStatus).handler(async ({ input }) => {
			return this.service.setStatus(input.id, input.status, input.updatedById)
		})
	}

	@Implement(v1.financeFms.delete)
	async remove() {
		return implement(v1.financeFms.delete).handler(async ({ input }) => {
			return this.service.remove(input.id)
		})
	}
}
