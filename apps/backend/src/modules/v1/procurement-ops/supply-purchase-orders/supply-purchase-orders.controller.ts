import { Controller } from "@nestjs/common"
import { Implement } from "@orpc/nest"
import { implement } from "@orpc/server"

import { v1 } from "@/config/api-versions.config"

import { SupplyPurchaseOrdersService } from "./supply-purchase-orders.service"

@Controller()
export class SupplyPurchaseOrdersController {
	constructor(private readonly service: SupplyPurchaseOrdersService) {}

	@Implement(v1.supplyPurchaseOrders.list)
	async list() {
		return implement(v1.supplyPurchaseOrders.list).handler(async ({ input }) => {
			return this.service.list(input)
		})
	}

	@Implement(v1.supplyPurchaseOrders.get)
	async get() {
		return implement(v1.supplyPurchaseOrders.get).handler(async ({ input }) => {
			return this.service.get(input.id)
		})
	}

	@Implement(v1.supplyPurchaseOrders.create)
	async create() {
		return implement(v1.supplyPurchaseOrders.create).handler(async ({ input }) => {
			return this.service.create(input)
		})
	}

	@Implement(v1.supplyPurchaseOrders.update)
	async update() {
		return implement(v1.supplyPurchaseOrders.update).handler(async ({ input }) => {
			return this.service.update(input)
		})
	}

	@Implement(v1.supplyPurchaseOrders.setStatus)
	async setStatus() {
		return implement(v1.supplyPurchaseOrders.setStatus).handler(async ({ input }) => {
			return this.service.setStatus(input)
		})
	}

	@Implement(v1.supplyPurchaseOrders.delete)
	async remove() {
		return implement(v1.supplyPurchaseOrders.delete).handler(async ({ input }) => {
			return this.service.remove(input.id)
		})
	}
}
