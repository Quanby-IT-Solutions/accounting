import { z } from "zod"

export const ItemSchema = z.object({
	id: z.number(),
	stockNo: z.string(),
	description: z.string(),
	unit: z.string(),
	category: z.enum(["Supplies", "Semi-Expendable", "PPE"]),
	estimatedUsefulLifeMonths: z.number().nullable(),
	createdAt: z.date(),
	updatedAt: z.date(),
})

export const ItemIdSchema = z.object({
	id: z.number(),
})

export const CreateItemSchema = z.object({
	stockNo: z.string(),
	description: z.string(),
	unit: z.string(),
	category: z.enum(["Supplies", "Semi-Expendable", "PPE"]),
	estimatedUsefulLifeMonths: z.number().optional(),
})

export const UpdateItemSchema = z.object({
	id: z.number(),
	stockNo: z.string().optional(),
	description: z.string().optional(),
	unit: z.string().optional(),
	category: z.enum(["Supplies", "Semi-Expendable", "PPE"]).optional(),
	estimatedUsefulLifeMonths: z.number().nullable().optional(),
})

export const ListItemsSchema = z.object({
	search: z.string().optional(),
})

export type Item = z.infer<typeof ItemSchema>
export type CreateItemInput = z.infer<typeof CreateItemSchema>
export type UpdateItemInput = z.infer<typeof UpdateItemSchema>
