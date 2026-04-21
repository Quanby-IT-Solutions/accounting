import { Injectable } from "@nestjs/common"
import { eq, or, sql } from "drizzle-orm"

import { createDBClient } from "@repo/db/client"
import { inventoryBatches, items } from "@repo/db/schema"

type TrailEntry = {
	period: string
	runDate: string
	monthlyDepreciation: number
	accumulatedToDate: number
	bookValue: number
	postedBy: string
}

@Injectable()
export class InventoryBatchesService {
	private readonly db = createDBClient()

	/**
	 * List inventory batches joined with item info (category + useful life)
	 * Used for automated depreciation calculation (Requirement 2.10)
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
				warehouseLocation: inventoryBatches.warehouseLocation,
				status: inventoryBatches.status,
				createdAt: inventoryBatches.createdAt,
				updatedAt: inventoryBatches.updatedAt,
				depreciationTrail: inventoryBatches.depreciationTrail,
				// Item fields joined
				itemStockNo: items.stockNo,
				itemDescription: items.description,
				itemUnit: items.unit,
				itemCategory: items.category,
				estimatedUsefulLifeMonths: items.estimatedUsefulLifeMonths,
			})
			.from(inventoryBatches)
			.innerJoin(items, eq(inventoryBatches.itemId, items.id))

		let filtered = rows
		if (categories && categories.length > 0) {
			filtered = filtered.filter(row => categories.includes(row.itemCategory))
		}
		if (depreciableOnly) {
			filtered = filtered.filter(
				row =>
					row.estimatedUsefulLifeMonths !== null &&
					row.estimatedUsefulLifeMonths > 0 &&
					row.acquisitionDate !== null &&
					Number(row.unitCost) > 0
			)
		}

		return filtered
	}

	/**
	 * Look up inventory batches by batchNo or itemStockNo.
	 * Used by the barcode scanner feature to resolve a scanned code to an item.
	 */
	async lookupByCode(code: string) {
		const trimmed = code.trim().toUpperCase()
		const escapedCode = trimmed.replace(/[%_]/g, "\\$&")
		return this.db
			.select({
				id: inventoryBatches.id,
				itemId: inventoryBatches.itemId,
				batchNo: inventoryBatches.batchNo,
				initialQty: inventoryBatches.initialQty,
				availableQty: inventoryBatches.availableQty,
				unitCost: inventoryBatches.unitCost,
				acquisitionDate: inventoryBatches.acquisitionDate,
				accumulatedDepreciation: inventoryBatches.accumulatedDepreciation,
				bookValue: inventoryBatches.bookValue,
				warehouseLocation: inventoryBatches.warehouseLocation,
				status: inventoryBatches.status,
				createdAt: inventoryBatches.createdAt,
				updatedAt: inventoryBatches.updatedAt,
				depreciationTrail: inventoryBatches.depreciationTrail,
				itemStockNo: items.stockNo,
				itemDescription: items.description,
				itemUnit: items.unit,
				itemCategory: items.category,
				estimatedUsefulLifeMonths: items.estimatedUsefulLifeMonths,
			})
			.from(inventoryBatches)
			.innerJoin(items, eq(inventoryBatches.itemId, items.id))
			.where(
				or(
					eq(inventoryBatches.batchNo, trimmed),
					eq(items.stockNo, trimmed),
					// Supports serialized unit barcodes like:
					// - BC-{ITEMCODE}-{SEQ}
					// - BC-{ITEMCODE}-{BATCHNO}-{SEQ}
					// - BC-{item4}-{batch4}-{seq4} (compact format)
					// by checking whether scanned code embeds known stock no / batch no.
					sql`${trimmed} LIKE CONCAT('BC-', ${items.stockNo}, '-%')`,
					sql`${trimmed} LIKE CONCAT('BC-', ${items.stockNo}, '-', ${inventoryBatches.batchNo}, '-%')`,
					sql`${trimmed} LIKE CONCAT('BC-', RIGHT(REPLACE(${items.stockNo}, '-', ''), 4), '-%')`,
					sql`${trimmed} LIKE CONCAT(
					'BC-',
					RIGHT(REPLACE(${items.stockNo}, '-', ''), 4),
					'-',
					RIGHT(REPLACE(${inventoryBatches.batchNo}, '-', ''), 4),
					'-%'
				)`,
					// Fallback contains checks for legacy barcode variants.
					sql`${trimmed} LIKE CONCAT('%', ${items.stockNo}, '%')`,
					sql`${trimmed} LIKE CONCAT('%', ${inventoryBatches.batchNo}, '%')`,
					// If scanner sends wildcard-like chars, compare safely as literal.
					sql`${items.stockNo} LIKE ${escapedCode} ESCAPE '\\'`,
					sql`${inventoryBatches.batchNo} LIKE ${escapedCode} ESCAPE '\\'`
				)
			)
	}

	/**
	 * Update accumulated depreciation and book value for a batch.
	 * Appends a new depreciation trail entry for the period if not already present.
	 */
	async updateDepreciation(
		batchId: number,
		params: {
			accumulatedDepreciation: number
			bookValue: number
			period?: string
			monthlyDepreciation?: number
		}
	) {
		const now = new Date()

		const [current] = await this.db
			.select({ depreciationTrail: inventoryBatches.depreciationTrail })
			.from(inventoryBatches)
			.where(eq(inventoryBatches.id, batchId))

		const currentTrail: TrailEntry[] = (current?.depreciationTrail as TrailEntry[] | null) ?? []
		let newTrail = currentTrail

		if (params.period && params.monthlyDepreciation !== undefined) {
			const alreadyPosted = currentTrail.some(e => e.period === params.period)
			if (!alreadyPosted) {
				newTrail = [
					...currentTrail,
					{
						period: params.period,
						runDate: now.toISOString(),
						monthlyDepreciation: Math.round(params.monthlyDepreciation * 100) / 100,
						accumulatedToDate: Math.round(params.accumulatedDepreciation * 100) / 100,
						bookValue: Math.round(params.bookValue * 100) / 100,
						postedBy: "system.auto",
					},
				]
			}
		}

		const [updated] = await this.db
			.update(inventoryBatches)
			.set({
				accumulatedDepreciation: String(params.accumulatedDepreciation),
				bookValue: String(params.bookValue),
				depreciationTrail: newTrail,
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
	 * Bulk update depreciation for multiple batches.
	 * Appends a trail entry per period for each batch that lacks it.
	 */
	async bulkUpdateDepreciation(
		updates: Array<{
			batchId: number
			accumulatedDepreciation: number
			bookValue: number
			period?: string
			monthlyDepreciation?: number
		}>
	) {
		const now = new Date()

		const results = await Promise.all(
			updates.map(async update => {
				const [current] = await this.db
					.select({ depreciationTrail: inventoryBatches.depreciationTrail })
					.from(inventoryBatches)
					.where(eq(inventoryBatches.id, update.batchId))

				const currentTrail: TrailEntry[] = (current?.depreciationTrail as TrailEntry[] | null) ?? []
				let newTrail = currentTrail

				if (update.period && update.monthlyDepreciation !== undefined) {
					const alreadyPosted = currentTrail.some(e => e.period === update.period)
					if (!alreadyPosted) {
						newTrail = [
							...currentTrail,
							{
								period: update.period,
								runDate: now.toISOString(),
								monthlyDepreciation: Math.round(update.monthlyDepreciation * 100) / 100,
								accumulatedToDate: Math.round(update.accumulatedDepreciation * 100) / 100,
								bookValue: Math.round(update.bookValue * 100) / 100,
								postedBy: "system.auto",
							},
						]
					}
				}

				return this.db
					.update(inventoryBatches)
					.set({
						accumulatedDepreciation: String(update.accumulatedDepreciation),
						bookValue: String(update.bookValue),
						depreciationTrail: newTrail,
						updatedAt: now,
					})
					.where(eq(inventoryBatches.id, update.batchId))
					.returning({ id: inventoryBatches.id })
			})
		)
		return { updatedCount: results.length }
	}
}
