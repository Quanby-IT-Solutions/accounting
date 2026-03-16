import { Controller } from "@nestjs/common"
import { Implement } from "@orpc/nest"
import { implement } from "@orpc/server"

import { v1 } from "@/config/api-versions.config"

import { PurchaseRequestsService } from "./purchase-requests.service"

@Controller()
export class PurchaseRequestsController {
	constructor(private readonly service: PurchaseRequestsService) {}

	@Implement(v1.purchaseRequests.list)
	async list() {
		return implement(v1.purchaseRequests.list).handler(async () => {
			return this.service.list()
		})
	}

	@Implement(v1.purchaseRequests.get)
	async get() {
		return implement(v1.purchaseRequests.get).handler(async ({ input }) => {
			return this.service.get(input.id)
		})
	}

	@Implement(v1.purchaseRequests.create)
	async create() {
		return implement(v1.purchaseRequests.create).handler(async ({ input }) => {
			return this.service.createPR(input)
		})
	}

	@Implement(v1.purchaseRequests.update)
	async update() {
		return implement(v1.purchaseRequests.update).handler(async ({ input }) => {
			return this.service.updatePR(input)
		})
	}

	@Implement(v1.purchaseRequests.delete)
	async remove() {
		return implement(v1.purchaseRequests.delete).handler(async ({ input }) => {
			return this.service.removePR(input.id)
		})
	}
}
