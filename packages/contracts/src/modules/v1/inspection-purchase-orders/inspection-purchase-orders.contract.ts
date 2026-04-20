import { oc } from "@orpc/contract"
import { z } from "zod"

import {
	CreateInspectionPurchaseOrderSchema,
	InspectionPurchaseOrderIdSchema,
	InspectionPurchaseOrderSchema,
	ListInspectionPurchaseOrdersSchema,
	SetInspectionPurchaseOrderStatusSchema,
	UpdateInspectionPurchaseOrderSchema,
} from "./inspection-purchase-orders.schema.js"

export const inspectionPurchaseOrdersContract = {
	list: oc
		.route({
			method: "GET",
			path: "/inspection-purchase-orders",
			summary: "List inspection purchase orders",
			tags: ["Inspection Purchase Orders"],
		})
		.input(ListInspectionPurchaseOrdersSchema.optional())
		.output(z.array(InspectionPurchaseOrderSchema)),

	get: oc
		.route({
			method: "GET",
			path: "/inspection-purchase-orders/{id}",
			summary: "Get inspection purchase order by reference number",
			tags: ["Inspection Purchase Orders"],
		})
		.input(InspectionPurchaseOrderIdSchema)
		.output(InspectionPurchaseOrderSchema),

	create: oc
		.route({
			method: "POST",
			path: "/inspection-purchase-orders",
			summary: "Create inspection purchase order",
			tags: ["Inspection Purchase Orders"],
		})
		.input(CreateInspectionPurchaseOrderSchema)
		.output(InspectionPurchaseOrderSchema),

	update: oc
		.route({
			method: "PATCH",
			path: "/inspection-purchase-orders/{id}",
			summary: "Update inspection purchase order",
			tags: ["Inspection Purchase Orders"],
		})
		.input(UpdateInspectionPurchaseOrderSchema)
		.output(InspectionPurchaseOrderSchema),

	setStatus: oc
		.route({
			method: "POST",
			path: "/inspection-purchase-orders/{id}/status",
			summary: "Change inspection purchase order status",
			tags: ["Inspection Purchase Orders"],
		})
		.input(SetInspectionPurchaseOrderStatusSchema)
		.output(InspectionPurchaseOrderSchema),

	delete: oc
		.route({
			method: "DELETE",
			path: "/inspection-purchase-orders/{id}",
			summary: "Delete inspection purchase order",
			tags: ["Inspection Purchase Orders"],
		})
		.input(InspectionPurchaseOrderIdSchema)
		.output(z.object({ ok: z.boolean(), id: z.string() })),
}

export type InspectionPurchaseOrdersContract = typeof inspectionPurchaseOrdersContract
