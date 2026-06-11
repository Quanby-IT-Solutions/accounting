import { oc } from "@orpc/contract"
import { z } from "zod"

import {
	ApproveDiscountSchema,
	CreateDiscountSchema,
	DiscountIdSchema,
	DiscountSchema,
	ListDiscountsSchema,
	RejectDiscountSchema,
	ReverseDiscountSchema,
	UpdateDiscountSchema,
} from "./discounts.schema.js"

const DISCOUNTS_TAG = "Discounts"

export const discountsContract = {
	list: oc
		.route({
			method: "GET",
			path: "/discounts",
			summary: "List discounts",
			tags: [DISCOUNTS_TAG],
		})
		.input(ListDiscountsSchema.optional())
		.output(z.array(DiscountSchema)),

	get: oc
		.route({
			method: "GET",
			path: "/discounts/{id}",
			summary: "Get discount detail",
			tags: [DISCOUNTS_TAG],
		})
		.input(DiscountIdSchema)
		.output(DiscountSchema),

	create: oc
		.route({
			method: "POST",
			path: "/discounts",
			summary: "Create a discount",
			tags: [DISCOUNTS_TAG],
		})
		.input(CreateDiscountSchema)
		.output(DiscountSchema),

	update: oc
		.route({
			method: "PATCH",
			path: "/discounts/{id}",
			summary: "Update a discount",
			tags: [DISCOUNTS_TAG],
		})
		.input(UpdateDiscountSchema)
		.output(DiscountSchema),

	approve: oc
		.route({
			method: "POST",
			path: "/discounts/{id}/approve",
			summary: "Approve and apply a discount",
			tags: [DISCOUNTS_TAG],
		})
		.input(ApproveDiscountSchema)
		.output(DiscountSchema),

	reject: oc
		.route({
			method: "POST",
			path: "/discounts/{id}/reject",
			summary: "Reject a pending discount",
			tags: [DISCOUNTS_TAG],
		})
		.input(RejectDiscountSchema)
		.output(z.object({ ok: z.boolean(), id: z.number() })),

	reverse: oc
		.route({
			method: "POST",
			path: "/discounts/{id}/reverse",
			summary: "Reverse an applied discount",
			tags: [DISCOUNTS_TAG],
		})
		.input(ReverseDiscountSchema)
		.output(DiscountSchema),
} as const

export type DiscountsContract = typeof discountsContract
