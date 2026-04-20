import { z } from "zod"

export const deliveryReceiptStatuses = ["Draft", "Confirmed", "Inspected"] as const

export const DeliveryReceiptStatusSchema = z.enum(deliveryReceiptStatuses)

export const DeliveryReceiptLineSchema = z.object({
	id: z.number().optional(),
	lineNo: z.number().optional(),
	itemDescription: z.string(),
	quantityReceived: z.string(),
	condition: z.string().optional(),
	remarks: z.string().optional(),
})

export const CreateDeliveryReceiptLineSchema = z.object({
	itemDescription: z.string().min(1),
	quantityReceived: z.string().min(1),
	condition: z.string().optional(),
	remarks: z.string().optional(),
})

export const DeliveryReceiptSchema = z.object({
	id: z.string(),
	drNo: z.string(),
	poNo: z.string(),
	supplierId: z.number().nullable().optional(),
	supplierName: z.string(),
	deliveryDate: z.string(),
	status: DeliveryReceiptStatusSchema,
	createdById: z.string(),
	lineItems: z.array(DeliveryReceiptLineSchema),
	createdAt: z.string(),
	updatedAt: z.string(),
})

export const DeliveryReceiptIdSchema = z.object({
	id: z.string(),
})

export const ListDeliveryReceiptsSchema = z.object({
	search: z.string().optional(),
	status: DeliveryReceiptStatusSchema.optional(),
	poNo: z.string().optional(),
})

export const CreateDeliveryReceiptSchema = z.object({
	poNo: z.string().min(1),
	supplierId: z.number().int().positive().optional(),
	deliveryDate: z.string().optional(),
	createdById: z.string().optional(),
	status: DeliveryReceiptStatusSchema.optional(),
	lineItems: z.array(CreateDeliveryReceiptLineSchema).min(1),
})

export const UpdateDeliveryReceiptSchema = z.object({
	id: z.string(),
	poNo: z.string().min(1).optional(),
	supplierId: z.number().int().positive().optional(),
	deliveryDate: z.string().optional(),
	createdById: z.string().optional(),
	status: DeliveryReceiptStatusSchema.optional(),
	lineItems: z.array(CreateDeliveryReceiptLineSchema).optional(),
})

export const SetDeliveryReceiptStatusSchema = z.object({
	id: z.string(),
	status: DeliveryReceiptStatusSchema,
})

export type DeliveryReceipt = z.infer<typeof DeliveryReceiptSchema>
export type CreateDeliveryReceiptInput = z.infer<typeof CreateDeliveryReceiptSchema>
export type UpdateDeliveryReceiptInput = z.infer<typeof UpdateDeliveryReceiptSchema>
