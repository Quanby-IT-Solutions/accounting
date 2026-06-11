import { oc } from "@orpc/contract"
import { z } from "zod"

import {
	ApproveSalesReturnSchema,
	ListSalesReturnsSchema,
	PostSalesReturnSchema,
	RejectSalesReturnSchema,
	RequestSalesReturnSchema,
	SalesReturnIdSchema,
	SalesReturnSchema,
	UpdateSalesReturnSchema,
} from "./sales-returns.schema.js"

const SALES_RETURNS_TAG = "Sales Returns"

export const salesReturnsContract = {
	list: oc
		.route({
			method: "GET",
			path: "/sales-returns",
			summary: "List sales returns",
			tags: [SALES_RETURNS_TAG],
		})
		.input(ListSalesReturnsSchema.optional())
		.output(z.array(SalesReturnSchema)),

	get: oc
		.route({
			method: "GET",
			path: "/sales-returns/{id}",
			summary: "Get sales return detail",
			tags: [SALES_RETURNS_TAG],
		})
		.input(SalesReturnIdSchema)
		.output(SalesReturnSchema),

	request: oc
		.route({
			method: "POST",
			path: "/sales-returns",
			summary: "Request a sales return",
			tags: [SALES_RETURNS_TAG],
		})
		.input(RequestSalesReturnSchema)
		.output(SalesReturnSchema),

	update: oc
		.route({
			method: "PATCH",
			path: "/sales-returns/{id}",
			summary: "Update a pending sales return request",
			tags: [SALES_RETURNS_TAG],
		})
		.input(UpdateSalesReturnSchema)
		.output(SalesReturnSchema),

	approve: oc
		.route({
			method: "POST",
			path: "/sales-returns/{id}/approve",
			summary: "Approve sales return request",
			tags: [SALES_RETURNS_TAG],
		})
		.input(ApproveSalesReturnSchema)
		.output(SalesReturnSchema),

	reject: oc
		.route({
			method: "POST",
			path: "/sales-returns/{id}/reject",
			summary: "Reject sales return request",
			tags: [SALES_RETURNS_TAG],
		})
		.input(RejectSalesReturnSchema)
		.output(SalesReturnSchema),

	post: oc
		.route({
			method: "POST",
			path: "/sales-returns/{id}/post",
			summary: "Post approved sales return and create reversal",
			tags: [SALES_RETURNS_TAG],
		})
		.input(PostSalesReturnSchema)
		.output(SalesReturnSchema),
} as const

export type SalesReturnsContract = typeof salesReturnsContract
