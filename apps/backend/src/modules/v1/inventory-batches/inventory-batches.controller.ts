import { Controller } from "@nestjs/common"
import { Implement } from "@orpc/nest"
import { implement } from "@orpc/server"

import { v1 } from "@/config/api-versions.config"

import { InventoryBatchesService } from "./inventory-batches.service"

@Controller()
export class InventoryBatchesController {
	constructor(private readonly svc: InventoryBatchesService) {}

	@Implement(v1.inventoryBatches.list)
	async list() {
		return implement(v1.inventoryBatches.list).handler(async ({ input }) => {
			const categories = input?.categories
				? input.categories.split(",").map(c => c.trim()).filter(Boolean)
				: undefined
			const depreciableOnly = input?.depreciableOnly === "true"
			return this.svc.listWithItems(categories, depreciableOnly)
		})
	}

	@Implement(v1.inventoryBatches.updateDepreciation)
	async updateDepreciation() {
		return implement(v1.inventoryBatches.updateDepreciation).handler(async ({ input }) => {
			const result = await this.svc.updateDepreciation(input.id, {
				accumulatedDepreciation: input.accumulatedDepreciation,
				bookValue: input.bookValue,
			})
			if (!result) throw new Error(`Batch ${input.id} not found`)
			return result
		})
	}

	@Implement(v1.inventoryBatches.bulkUpdateDepreciation)
	async bulkUpdateDepreciation() {
		return implement(v1.inventoryBatches.bulkUpdateDepreciation).handler(async ({ input }) => {
			return this.svc.bulkUpdateDepreciation(input.updates)
		})
	}

	@Implement(v1.inventoryBatches.lookupByCode)
	async lookupByCode() {
		return implement(v1.inventoryBatches.lookupByCode).handler(async ({ input }) => {
			return this.svc.lookupByCode(input.code)
		})
	}
}
