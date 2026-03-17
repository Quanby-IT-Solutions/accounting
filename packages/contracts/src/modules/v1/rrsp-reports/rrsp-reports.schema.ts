import { z } from "zod"

export const RrspItemSchema = z.object({
	id: z.number().optional(),
	lineNo: z.number().optional(),
	itemDescription: z.string().optional(),
	quantity: z.string(),
	icsNo: z.string().optional(),
	endUser: z.string().optional(),
	remarks: z.string().optional(),
})

export const RrspReportSchema = z.object({
	id: z.number(),
	rrspNo: z.string(),
	entityName: z.string().nullable().optional(),
	reportDate: z.string().nullable().optional(),
	returnedBy: z.string().nullable().optional(),
	returnedDate: z.string().nullable().optional(),
	receivedBy: z.string().nullable().optional(),
	receivedDate: z.string().nullable().optional(),
	// notNull columns 
	itemCode: z.string(),
	itemName: z.string(),
	// optional flat item detail columns
	itemDescription: z.string().nullable().optional(),
	quantity: z.string().nullable().optional(),
	icsNo: z.string().nullable().optional(),
	endUser: z.string().nullable().optional(),
	remarks: z.string().nullable().optional(),
	status: z.string(),
  
	items: z.array(RrspItemSchema).optional().default([]),
	createdAt: z.string(),
	updatedAt: z.string(),
})

export const RrspIdSchema = z.object({
	id: z.number(),
})

export const CreateRrspReportSchema = z.object({
	entityName: z.string().optional(),
	reportDate: z.string().optional(),
	rrspNo: z.string().optional(),
	returnedBy: z.string().optional(),
	returnedDate: z.string().optional(),
	receivedBy: z.string().optional(),
	receivedDate: z.string().optional(),
  // required by DB notNull constraint
	itemCode: z.string(),
	itemName: z.string(),
	// optional flat columns
	itemDescription: z.string().optional(),
	quantity: z.string().optional(),
	icsNo: z.string().optional(),
	endUser: z.string().optional(),
	remarks: z.string().optional(),
	items: z
		.array(
			z.object({
				itemDescription: z.string().optional(),
				quantity: z.string(),
				icsNo: z.string().optional(),
				endUser: z.string().optional(),
				remarks: z.string().optional(),
			}),
		)
		.optional(),
})

export const UpdateRrspReportSchema = z.object({
	id: z.number(),
	entityName: z.string().optional(),
	reportDate: z.string().optional(),
	rrspNo: z.string().optional(),
	returnedBy: z.string().optional(),
	returnedDate: z.string().optional(),
	receivedBy: z.string().optional(),
	receivedDate: z.string().optional(),
	// optional on update — only provided when changing items
	itemCode: z.string().optional(),
	itemName: z.string().optional(),
	itemDescription: z.string().optional(),
	quantity: z.string().optional(),
	icsNo: z.string().optional(),
	endUser: z.string().optional(),
	remarks: z.string().optional(),
	status: z.string().optional(),
	items: z
		.array(
			z.object({
				itemDescription: z.string().optional(),
				quantity: z.string(),
				icsNo: z.string().optional(),
				endUser: z.string().optional(),
				remarks: z.string().optional(),
			}),
		)
		.optional(),
})

export type RrspReport = z.infer<typeof RrspReportSchema>
export type RrspItem = z.infer<typeof RrspItemSchema>
export type CreateRrspReportInput = z.infer<typeof CreateRrspReportSchema>
export type UpdateRrspReportInput = z.infer<typeof UpdateRrspReportSchema>