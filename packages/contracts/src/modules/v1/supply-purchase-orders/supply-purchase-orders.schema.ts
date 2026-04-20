import { z } from "zod"

export const supplyPurchaseOrderStatuses = [
	"Pending",
	"In Delivery",
	"Completed",
	"Cancelled",
] as const

export const SupplyPurchaseOrderStatusSchema = z.enum(supplyPurchaseOrderStatuses)

export const SupplyPurchaseOrderLineSchema = z.object({
	id: z.number().optional(),
	lineNo: z.number().optional(),
	itemDescription: z.string(),
	quantity: z.string(),
	unitPrice: z.string(),
	lineTotal: z.string().optional(),
})

export const CreateSupplyPurchaseOrderLineSchema = z.object({
	itemDescription: z.string().min(1),
	quantity: z.string().min(1),
	unitPrice: z.string().min(1),
})

export const SupplyPurchaseOrderSchema = z.object({
	id: z.string(),
	poNo: z.string(),
	prReference: z.string(),
	obrReference: z.string(),
	supplierId: z.number().nullable().optional(),
	supplierName: z.string(),
	totalAmount: z.string(),
	expectedDeliveryDate: z.string(),
	status: SupplyPurchaseOrderStatusSchema,
	fiscalYear: z.string(),
	lineItems: z.array(SupplyPurchaseOrderLineSchema),
	createdAt: z.string(),
	updatedAt: z.string(),
})

export const SupplyPurchaseOrderIdSchema = z.object({
	id: z.string(),
})

export const ListSupplyPurchaseOrdersSchema = z.object({
	search: z.string().optional(),
	status: SupplyPurchaseOrderStatusSchema.optional(),
	supplierId: z.number().optional(),
})

export const CreateSupplyPurchaseOrderSchema = z.object({
	prReference: z.string().min(1).optional(),
	obrReference: z.string().min(1).optional(),
	supplierId: z.number().int().positive(),
	expectedDeliveryDate: z.string().optional(),
	fiscalYear: z.string().optional(),
	status: SupplyPurchaseOrderStatusSchema.optional(),
	lineItems: z.array(CreateSupplyPurchaseOrderLineSchema).min(1),
})

export const UpdateSupplyPurchaseOrderSchema = z.object({
	id: z.string(),
	prReference: z.string().min(1).optional(),
	obrReference: z.string().min(1).optional(),
	supplierId: z.number().int().positive().optional(),
	expectedDeliveryDate: z.string().optional(),
	fiscalYear: z.string().optional(),
	status: SupplyPurchaseOrderStatusSchema.optional(),
	lineItems: z.array(CreateSupplyPurchaseOrderLineSchema).optional(),
})

export const SetSupplyPurchaseOrderStatusSchema = z.object({
	id: z.string(),
	status: SupplyPurchaseOrderStatusSchema,
})

export type SupplyPurchaseOrder = z.infer<typeof SupplyPurchaseOrderSchema>
export type CreateSupplyPurchaseOrderInput = z.infer<typeof CreateSupplyPurchaseOrderSchema>
export type UpdateSupplyPurchaseOrderInput = z.infer<typeof UpdateSupplyPurchaseOrderSchema>
