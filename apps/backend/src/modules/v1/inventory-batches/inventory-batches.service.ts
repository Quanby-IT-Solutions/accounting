import { Injectable } from "@nestjs/common"
import { and, eq, inArray, isNotNull } from "drizzle-orm"

import { createDBClient } from "@repo/db/client"
import { inventoryBatches, items } from "@repo/db/schema"

@Injectable()
export class InventoryBatchesService {
	private readonly db = createDBClient()

	/**
	 * List inventory batches joined with item info (category + useful life)
	 * Used for automated depreciation calculation (Requirement 2.10)
	 * 
	 * @param categories - Filter by category (e.g. ["Semi-Expendable","PPE"])
	 * @param depreciableOnly - If true, only return batches with estimatedUsefulLifeMonths > 0
	 */
	async listWithItems(categories?: string[], depreciableOnly = false) {
		const rows = await this.db
			.select({
				// Batch fields
				id: inventoryBatches.id,
				itemId: inventoryBatches.itemId,
				batchNo: inventoryBatches.batchNo,
				initialQty: inventoryBatches.initialQty,
				availableQty: inventoryBatches.availableQty,
				unitCost: inventoryBatches.unitCost,
				acquisitionDate: inventoryBatches.acquisitionDate,
				accumulatedDepreciation: inventoryBatches.accumulatedDepreciation,
				bookValue: inventoryBatches.bookValue,
				status: inventoryBatches.status,
				createdAt: inventoryBatches.createdAt,
				updatedAt: inventoryBatches.updatedAt,
				// Item fields joined
				itemStockNo: items.stockNo,
				itemDescription: items.description,
				itemUnit: items.unit,
				itemCategory: items.category,
				estimatedUsefulLifeMonths: items.estimatedUsefulLifeMonths,
			})
			.from(inventoryBatches)
			.innerJoin(items, eq(inventoryBatches.itemId, items.id))

		// Filter by category if provided
		let filtered = rows
		if (categories && categories.length > 0) {
			filtered = filtered.filter(row => categories.includes(row.itemCategory))
		}

		// Filter to only depreciable batches (have useful life and acquisition date)
		if (depreciableOnly) {
			filtered = filtered.filter(
				row => row.estimatedUsefulLifeMonths !== null &&
					row.estimatedUsefulLifeMonths > 0 &&
					row.acquisitionDate !== null &&
					Number(row.unitCost) > 0
			)
		}

		return filtered
	}

	/**
	 * Update accumulated depreciation and book value for a batch
	 * Called when automated depreciation calculation runs on page load
	 */
	async updateDepreciation(batchId: number, params: {
		accumulatedDepreciation: number
		bookValue: number
	}) {
		const now = new Date()
		const [updated] = await this.db
			.update(inventoryBatches)
			.set({
				accumulatedDepreciation: String(params.accumulatedDepreciation),
				bookValue: String(params.bookValue),
				updatedAt: now,
			})
			.where(eq(inventoryBatches.id, batchId))
			.returning({
				id: inventoryBatches.id,
				accumulatedDepreciation: inventoryBatches.accumulatedDepreciation,
				bookValue: inventoryBatches.bookValue,
				updatedAt: inventoryBatches.updatedAt,
			})

		return updated
	}

	/**
	 * Batch update multiple depreciation records at once
	 * More efficient than individual updates for auto-calculation on page load
	 */
	async bulkUpdateDepreciation(updates: Array<{ batchId: number; accumulatedDepreciation: number; bookValue: number }>) {
		const now = new Date()
		const results = await Promise.all(
			updates.map(update =>
				this.db
					.update(inventoryBatches)
					.set({
						accumulatedDepreciation: String(update.accumulatedDepreciation),
						bookValue: String(update.bookValue),
						updatedAt: now,
					})
					.where(eq(inventoryBatches.id, update.batchId))
					.returning({ id: inventoryBatches.id })
			)
		)
		return { updatedCount: results.length }
	}
}
