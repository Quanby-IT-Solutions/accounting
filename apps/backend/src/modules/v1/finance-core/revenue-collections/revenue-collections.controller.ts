import { Controller } from "@nestjs/common"
import { Implement } from "@orpc/nest"
import { implement } from "@orpc/server"

import { v1 } from "@/config/api-versions.config"

import { RevenueCollectionsService } from "./revenue-collections.service"

@Controller()
export class RevenueCollectionsController {
	constructor(private readonly service: RevenueCollectionsService) {}

	@Implement(v1.revenueCollections.list)
	async list() {
		return implement(v1.revenueCollections.list).handler(async ({ input }) => this.service.list(input ?? {}))
	}

	@Implement(v1.revenueCollections.get)
	async get() {
		return implement(v1.revenueCollections.get).handler(async ({ input }) => this.service.get(input.id))
	}

	@Implement(v1.revenueCollections.create)
	async create() {
		return implement(v1.revenueCollections.create).handler(async ({ input }) => this.service.create(input))
	}

	@Implement(v1.revenueCollections.update)
	async update() {
		return implement(v1.revenueCollections.update).handler(async ({ input }) => this.service.update(input))
	}

	@Implement(v1.revenueCollections.setStatus)
	async setStatus() {
		return implement(v1.revenueCollections.setStatus).handler(async ({ input }) =>
			this.service.setStatus(input.id, input.status, input.updatedById),
		)
	}

	@Implement(v1.revenueCollections.delete)
	async remove() {
		return implement(v1.revenueCollections.delete).handler(async ({ input }) => this.service.remove(input.id))
	}
}
