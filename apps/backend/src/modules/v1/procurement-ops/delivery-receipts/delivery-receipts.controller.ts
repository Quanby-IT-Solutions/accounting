import { Controller } from "@nestjs/common"
import { Implement } from "@orpc/nest"
import { implement } from "@orpc/server"

import { v1 } from "@/config/api-versions.config"

import { DeliveryReceiptsService } from "./delivery-receipts.service"

@Controller()
export class DeliveryReceiptsController {
	constructor(private readonly service: DeliveryReceiptsService) {}

	@Implement(v1.deliveryReceipts.list)
	async list() {
		return implement(v1.deliveryReceipts.list).handler(async ({ input }) => {
			return this.service.list(input)
		})
	}

	@Implement(v1.deliveryReceipts.get)
	async get() {
		return implement(v1.deliveryReceipts.get).handler(async ({ input }) => {
			return this.service.get(input.id)
		})
	}

	@Implement(v1.deliveryReceipts.create)
	async create() {
		return implement(v1.deliveryReceipts.create).handler(async ({ input }) => {
			return this.service.create(input)
		})
	}

	@Implement(v1.deliveryReceipts.update)
	async update() {
		return implement(v1.deliveryReceipts.update).handler(async ({ input }) => {
			return this.service.update(input)
		})
	}

	@Implement(v1.deliveryReceipts.setStatus)
	async setStatus() {
		return implement(v1.deliveryReceipts.setStatus).handler(async ({ input }) => {
			return this.service.setStatus(input)
		})
	}

	@Implement(v1.deliveryReceipts.delete)
	async remove() {
		return implement(v1.deliveryReceipts.delete).handler(async ({ input }) => {
			return this.service.remove(input.id)
		})
	}
}
