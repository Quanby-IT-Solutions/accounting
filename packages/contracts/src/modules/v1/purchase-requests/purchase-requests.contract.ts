import { oc } from "@orpc/contract"
import { z } from "zod"

import {
	CreatePurchaseRequestSchema,
	PurchaseRequestIdSchema,
	PurchaseRequestSchema,
	UpdatePurchaseRequestSchema,
} from "./purchase-requests.schema.js"

export const purchaseRequestsContract = {
	list: oc
		.route({
			method: "GET",
			path: "/purchase-requests",
			summary: "List all purchase requests",
			tags: ["Purchase Requests"],
		})
		.output(z.array(PurchaseRequestSchema)),

	get: oc
		.route({
			method: "GET",
			path: "/purchase-requests/{id}",
			summary: "Get purchase request by PR No.",
			tags: ["Purchase Requests"],
		})
		.input(PurchaseRequestIdSchema)
		.output(PurchaseRequestSchema),

	create: oc
		.route({
			method: "POST",
			path: "/purchase-requests",
			summary: "Create purchase request",
			tags: ["Purchase Requests"],
		})
		.input(CreatePurchaseRequestSchema)
		.output(PurchaseRequestSchema),

	update: oc
		.route({
			method: "PATCH",
			path: "/purchase-requests/{id}",
			summary: "Update purchase request",
			tags: ["Purchase Requests"],
		})
		.input(UpdatePurchaseRequestSchema)
		.output(PurchaseRequestSchema),

	delete: oc
		.route({
			method: "DELETE",
			path: "/purchase-requests/{id}",
			summary: "Delete purchase request",
			tags: ["Purchase Requests"],
		})
		.input(PurchaseRequestIdSchema)
		.output(z.object({ ok: z.boolean(), prNo: z.string() })),
}

export type PurchaseRequestsContract = typeof purchaseRequestsContract
