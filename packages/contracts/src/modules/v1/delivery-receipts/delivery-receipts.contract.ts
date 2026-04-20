import { oc } from "@orpc/contract"
import { z } from "zod"

import {
	CreateDeliveryReceiptSchema,
	DeliveryReceiptIdSchema,
	DeliveryReceiptSchema,
	ListDeliveryReceiptsSchema,
	SetDeliveryReceiptStatusSchema,
	UpdateDeliveryReceiptSchema,
} from "./delivery-receipts.schema.js"

export const deliveryReceiptsContract = {
	list: oc
		.route({
			method: "GET",
			path: "/delivery-receipts",
			summary: "List delivery receipts",
			tags: ["Delivery Receipts"],
		})
		.input(ListDeliveryReceiptsSchema.optional())
		.output(z.array(DeliveryReceiptSchema)),

	get: oc
		.route({
			method: "GET",
			path: "/delivery-receipts/{id}",
			summary: "Get delivery receipt by DR No.",
			tags: ["Delivery Receipts"],
		})
		.input(DeliveryReceiptIdSchema)
		.output(DeliveryReceiptSchema),

	create: oc
		.route({
			method: "POST",
			path: "/delivery-receipts",
			summary: "Create delivery receipt",
			tags: ["Delivery Receipts"],
		})
		.input(CreateDeliveryReceiptSchema)
		.output(DeliveryReceiptSchema),

	update: oc
		.route({
			method: "PATCH",
			path: "/delivery-receipts/{id}",
			summary: "Update delivery receipt",
			tags: ["Delivery Receipts"],
		})
		.input(UpdateDeliveryReceiptSchema)
		.output(DeliveryReceiptSchema),

	setStatus: oc
		.route({
			method: "POST",
			path: "/delivery-receipts/{id}/status",
			summary: "Change delivery receipt status",
			tags: ["Delivery Receipts"],
		})
		.input(SetDeliveryReceiptStatusSchema)
		.output(DeliveryReceiptSchema),

	delete: oc
		.route({
			method: "DELETE",
			path: "/delivery-receipts/{id}",
			summary: "Delete delivery receipt",
			tags: ["Delivery Receipts"],
		})
		.input(DeliveryReceiptIdSchema)
		.output(z.object({ ok: z.boolean(), id: z.string() })),
}

export type DeliveryReceiptsContract = typeof deliveryReceiptsContract
