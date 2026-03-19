import { z } from "zod"

export const InventoryBatchWithItemSchema = z.object({
	id: z.number(),
	itemId: z.number(),
	batchNo: z.string().nullable(),
	initialQty: z.string(),
	availableQty: z.string(),
	unitCost: z.string(),
	acquisitionDate: z.date().nullable(),
	accumulatedDepreciation: z.string(),
	bookValue: z.string(),
	status: z.string(),
	createdAt: z.date(),
	updatedAt: z.date(),
	// Joined item fields
	itemStockNo: z.string(),
	itemDescription: z.string(),
	itemUnit: z.string(),
	itemCategory: z.enum(["Supplies", "Semi-Expendable", "PPE"]),
	estimatedUsefulLifeMonths: z.number().nullable(),
})

export const ListInventoryBatchesSchema = z.object({
	categories: z.string().optional(),
	depreciableOnly: z.string().optional(),
})

export const UpdateBatchDepreciationSchema = z.object({
	id: z.number(),
	accumulatedDepreciation: z.number(),
	bookValue: z.number(),
})

export const BulkUpdateBatchDepreciationSchema = z.object({
	updates: z.array(z.object({
		batchId: z.number(),
		accumulatedDepreciation: z.number(),
		bookValue: z.number(),
	})),
})

export const BulkUpdateResultSchema = z.object({
	updatedCount: z.number(),
})

export const UpdatedBatchDepreciationSchema = z.object({
	id: z.number(),
	accumulatedDepreciation: z.string(),
	bookValue: z.string(),
	updatedAt: z.date(),
})
