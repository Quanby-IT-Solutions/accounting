import { oc } from "@orpc/contract"
import { z } from "zod"

import {
	BulkUpdateBatchDepreciationSchema,
	BulkUpdateResultSchema,
	InventoryBatchWithItemSchema,
	ListInventoryBatchesSchema,
	LookupBatchByCodeSchema,
	UpdateBatchDepreciationSchema,
	UpdatedBatchDepreciationSchema,
} from "./inventory-batches.schema.js"

export const inventoryBatchesContract = {
	list: oc
		.route({
			method: "GET",
			path: "/inventory-batches",
			summary: "List inventory batches with item info",
			description: "Returns inventory batches joined with item category and estimated useful life for depreciation calculation (Requirement 2.10)",
			tags: ["Inventory Batches"],
		})
		.input(ListInventoryBatchesSchema)
		.output(z.array(InventoryBatchWithItemSchema)),

	updateDepreciation: oc
		.route({
			method: "PATCH",
			path: "/inventory-batches/{id}/depreciation",
			summary: "Update depreciation values for a batch",
			description: "Updates accumulated depreciation and book value. Called by automated depreciation calculation.",
			tags: ["Inventory Batches"],
		})
		.input(UpdateBatchDepreciationSchema)
		.output(UpdatedBatchDepreciationSchema),

	bulkUpdateDepreciation: oc
		.route({
			method: "PATCH",
			path: "/inventory-batches/bulk-depreciation",
			summary: "Bulk update depreciation values for multiple batches",
			description: "Efficient bulk update of accumulated depreciation and book value for automated depreciation runs.",
			tags: ["Inventory Batches"],
		})
		.input(BulkUpdateBatchDepreciationSchema)
		.output(BulkUpdateResultSchema),

	lookupByCode: oc
		.route({
			method: "GET",
			path: "/inventory-batches/lookup",
			summary: "Look up inventory batches by barcode / stock no. / batch no.",
			description: "Returns all batches whose batchNo or itemStockNo matches the scanned code.",
			tags: ["Inventory Batches"],
		})
		.input(LookupBatchByCodeSchema)
		.output(z.array(InventoryBatchWithItemSchema)),
} as const

export type InventoryBatchesContract = typeof inventoryBatchesContract
