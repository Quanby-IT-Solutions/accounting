import { z } from "zod"

export const DepreciationTrailEntrySchema = z.object({
	period: z.string(),             // "YYYY-MM"
	runDate: z.string(),            // ISO date string when this period was posted
	monthlyDepreciation: z.number(),
	accumulatedToDate: z.number(),
	bookValue: z.number(),
	postedBy: z.string(),
})

export type DepreciationTrailEntry = z.infer<typeof DepreciationTrailEntrySchema>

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
	warehouseLocation: z.string().nullable(),
	status: z.string(),
	createdAt: z.date(),
	updatedAt: z.date(),
	// Joined item fields
	itemStockNo: z.string(),
	itemDescription: z.string(),
	itemUnit: z.string(),
	itemCategory: z.enum(["Supplies", "Semi-Expendable", "PPE"]),
	estimatedUsefulLifeMonths: z.number().nullable(),
	// Monthly depreciation audit trail
	depreciationTrail: z.array(DepreciationTrailEntrySchema).nullable(),
})

export const LookupBatchByCodeSchema = z.object({
	code: z.string(),
})

export const ListInventoryBatchesSchema = z.object({
	categories: z.string().optional(),
	depreciableOnly: z.string().optional(),
})

export const UpdateBatchDepreciationSchema = z.object({
	id: z.number(),
	accumulatedDepreciation: z.number(),
	bookValue: z.number(),
	period: z.string().optional(),
	monthlyDepreciation: z.number().optional(),
})

export const BulkUpdateBatchDepreciationSchema = z.object({
	updates: z.array(z.object({
		batchId: z.number(),
		accumulatedDepreciation: z.number(),
		bookValue: z.number(),
		period: z.string().optional(),
		monthlyDepreciation: z.number().optional(),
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
