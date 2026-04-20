import { Controller } from "@nestjs/common"
import { Implement } from "@orpc/nest"
import { implement } from "@orpc/server"

import { v1 } from "@/config/api-versions.config"

import { InspectionPurchaseOrdersService } from "./inspection-purchase-orders.service"

@Controller()
export class InspectionPurchaseOrdersController {
	constructor(private readonly service: InspectionPurchaseOrdersService) {}

	@Implement(v1.inspectionPurchaseOrders.list)
	async list() {
		return implement(v1.inspectionPurchaseOrders.list).handler(async ({ input }) => {
			return this.service.list(input)
		})
	}

	@Implement(v1.inspectionPurchaseOrders.get)
	async get() {
		return implement(v1.inspectionPurchaseOrders.get).handler(async ({ input }) => {
			return this.service.get(input.id)
		})
	}

	@Implement(v1.inspectionPurchaseOrders.create)
	async create() {
		return implement(v1.inspectionPurchaseOrders.create).handler(async ({ input }) => {
			return this.service.create(input)
		})
	}

	@Implement(v1.inspectionPurchaseOrders.update)
	async update() {
		return implement(v1.inspectionPurchaseOrders.update).handler(async ({ input }) => {
			return this.service.update(input)
		})
	}

	@Implement(v1.inspectionPurchaseOrders.setStatus)
	async setStatus() {
		return implement(v1.inspectionPurchaseOrders.setStatus).handler(async ({ input }) => {
			return this.service.setStatus(input)
		})
	}

	@Implement(v1.inspectionPurchaseOrders.delete)
	async remove() {
		return implement(v1.inspectionPurchaseOrders.delete).handler(async ({ input }) => {
			return this.service.remove(input.id)
		})
	}
}
