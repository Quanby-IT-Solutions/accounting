import { oc } from "@orpc/contract"
import { z } from "zod"

import {
	CreateSupplyPurchaseOrderSchema,
	ListSupplyPurchaseOrdersSchema,
	SetSupplyPurchaseOrderStatusSchema,
	SupplyPurchaseOrderIdSchema,
	SupplyPurchaseOrderSchema,
	UpdateSupplyPurchaseOrderSchema,
} from "./supply-purchase-orders.schema.js"

export const supplyPurchaseOrdersContract = {
	list: oc
		.route({
			method: "GET",
			path: "/supply-purchase-orders",
			summary: "List supply purchase orders",
			tags: ["Supply Purchase Orders"],
		})
		.input(ListSupplyPurchaseOrdersSchema.optional())
		.output(z.array(SupplyPurchaseOrderSchema)),

	get: oc
		.route({
			method: "GET",
			path: "/supply-purchase-orders/{id}",
			summary: "Get supply purchase order by PO No.",
			tags: ["Supply Purchase Orders"],
		})
		.input(SupplyPurchaseOrderIdSchema)
		.output(SupplyPurchaseOrderSchema),

	create: oc
		.route({
			method: "POST",
			path: "/supply-purchase-orders",
			summary: "Create supply purchase order",
			tags: ["Supply Purchase Orders"],
		})
		.input(CreateSupplyPurchaseOrderSchema)
		.output(SupplyPurchaseOrderSchema),

	update: oc
		.route({
			method: "PATCH",
			path: "/supply-purchase-orders/{id}",
			summary: "Update supply purchase order",
			tags: ["Supply Purchase Orders"],
		})
		.input(UpdateSupplyPurchaseOrderSchema)
		.output(SupplyPurchaseOrderSchema),

	setStatus: oc
		.route({
			method: "POST",
			path: "/supply-purchase-orders/{id}/status",
			summary: "Change supply purchase order status",
			tags: ["Supply Purchase Orders"],
		})
		.input(SetSupplyPurchaseOrderStatusSchema)
		.output(SupplyPurchaseOrderSchema),

	delete: oc
		.route({
			method: "DELETE",
			path: "/supply-purchase-orders/{id}",
			summary: "Delete supply purchase order",
			tags: ["Supply Purchase Orders"],
		})
		.input(SupplyPurchaseOrderIdSchema)
		.output(z.object({ ok: z.boolean(), id: z.string() })),
}

export type SupplyPurchaseOrdersContract = typeof supplyPurchaseOrdersContract
