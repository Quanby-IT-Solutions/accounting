import { z } from "zod"

export const inspectionPurchaseOrderStatuses = [
	"Pending Inspection",
	"Under Review",
	"Accepted",
	"Rejected",
] as const

export const InspectionPurchaseOrderStatusSchema = z.enum(inspectionPurchaseOrderStatuses)

export const InspectionPurchaseOrderSchema = z.object({
	id: z.string(),
	inspectionPoNo: z.string(),
	supplyPoNo: z.string(),
	supplierName: z.string(),
	inspectorName: z.string(),
	inspectionDate: z.string(),
	findings: z.string(),
	status: InspectionPurchaseOrderStatusSchema,
	createdAt: z.string(),
	updatedAt: z.string(),
})

export const InspectionPurchaseOrderIdSchema = z.object({
	id: z.string(),
})

export const ListInspectionPurchaseOrdersSchema = z.object({
	search: z.string().optional(),
	status: InspectionPurchaseOrderStatusSchema.optional(),
	supplyPoNo: z.string().optional(),
})

export const CreateInspectionPurchaseOrderSchema = z.object({
	supplyPoNo: z.string().min(1),
	inspectorName: z.string().optional(),
	inspectionDate: z.string().optional(),
	findings: z.string().optional(),
	status: InspectionPurchaseOrderStatusSchema.optional(),
})

export const UpdateInspectionPurchaseOrderSchema = z.object({
	id: z.string(),
	supplyPoNo: z.string().min(1).optional(),
	inspectorName: z.string().optional(),
	inspectionDate: z.string().optional(),
	findings: z.string().optional(),
	status: InspectionPurchaseOrderStatusSchema.optional(),
})

export const SetInspectionPurchaseOrderStatusSchema = z.object({
	id: z.string(),
	status: InspectionPurchaseOrderStatusSchema,
})

export type InspectionPurchaseOrder = z.infer<typeof InspectionPurchaseOrderSchema>
export type CreateInspectionPurchaseOrderInput = z.infer<typeof CreateInspectionPurchaseOrderSchema>
export type UpdateInspectionPurchaseOrderInput = z.infer<typeof UpdateInspectionPurchaseOrderSchema>
