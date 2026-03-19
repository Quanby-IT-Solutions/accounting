import { Body, Controller, Get, Param, Patch, Query } from "@nestjs/common"

import { InventoryBatchesService } from "./inventory-batches.service"

@Controller("inventory-batches")
export class InventoryBatchesController {
	constructor(private readonly svc: InventoryBatchesService) {}

	/**
	 * GET /api/v1/inventory-batches
	 * List inventory batches joined with item info for depreciation tracking
	 * 
	 * Query params:
	 *   - categories: comma-separated list of categories to filter by (e.g. "Semi-Expendable,PPE")
	 *   - depreciableOnly: "true" to only return batches eligible for depreciation
	 */
	@Get()
	async list(
		@Query("categories") categoriesRaw?: string,
		@Query("depreciableOnly") depreciableOnly?: string,
	) {
		const categories = categoriesRaw
			? categoriesRaw.split(",").map(c => c.trim()).filter(Boolean)
			: undefined

		return this.svc.listWithItems(categories, depreciableOnly === "true")
	}

	/**
	 * PATCH /api/v1/inventory-batches/:id/depreciation
	 * Update accumulated depreciation and book value for a specific batch
	 * Called by frontend auto-calculation on page load
	 */
	@Patch(":id/depreciation")
	async updateDepreciation(
		@Param("id") id: string,
		@Body() body: { accumulatedDepreciation: number; bookValue: number },
	) {
		return this.svc.updateDepreciation(Number(id), {
			accumulatedDepreciation: body.accumulatedDepreciation,
			bookValue: body.bookValue,
		})
	}

	/**
	 * PATCH /api/v1/inventory-batches/bulk-depreciation
	 * Bulk update depreciation for multiple batches at once
	 * More efficient for auto-calculation on page load
	 */
	@Patch("bulk-depreciation")
	async bulkUpdateDepreciation(
		@Body() body: { updates: Array<{ batchId: number; accumulatedDepreciation: number; bookValue: number }> },
	) {
		return this.svc.bulkUpdateDepreciation(body.updates)
	}
}
