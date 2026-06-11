import { oc } from "@orpc/contract"
import { z } from "zod"

import {
	ApproveRefundTransactionSchema,
	ListRefundTransactionsSchema,
	PostRefundTransactionSchema,
	RefundTransactionIdSchema,
	RefundTransactionSchema,
	RejectRefundTransactionSchema,
	RequestRefundTransactionSchema,
	UpdateRefundTransactionSchema,
} from "./refund-transactions.schema.js"

const REFUND_TRANSACTIONS_TAG = "Refund Transactions"

export const refundTransactionsContract = {
	list: oc
		.route({
			method: "GET",
			path: "/refund-transactions",
			summary: "List refund transactions",
			tags: [REFUND_TRANSACTIONS_TAG],
		})
		.input(ListRefundTransactionsSchema.optional())
		.output(z.array(RefundTransactionSchema)),

	get: oc
		.route({
			method: "GET",
			path: "/refund-transactions/{id}",
			summary: "Get refund transaction detail",
			tags: [REFUND_TRANSACTIONS_TAG],
		})
		.input(RefundTransactionIdSchema)
		.output(RefundTransactionSchema),

	request: oc
		.route({
			method: "POST",
			path: "/refund-transactions",
			summary: "Request a refund transaction",
			tags: [REFUND_TRANSACTIONS_TAG],
		})
		.input(RequestRefundTransactionSchema)
		.output(RefundTransactionSchema),

	update: oc
		.route({
			method: "PATCH",
			path: "/refund-transactions/{id}",
			summary: "Update a pending refund request",
			tags: [REFUND_TRANSACTIONS_TAG],
		})
		.input(UpdateRefundTransactionSchema)
		.output(RefundTransactionSchema),

	approve: oc
		.route({
			method: "POST",
			path: "/refund-transactions/{id}/approve",
			summary: "Approve refund request",
			tags: [REFUND_TRANSACTIONS_TAG],
		})
		.input(ApproveRefundTransactionSchema)
		.output(RefundTransactionSchema),

	reject: oc
		.route({
			method: "POST",
			path: "/refund-transactions/{id}/reject",
			summary: "Reject refund request",
			tags: [REFUND_TRANSACTIONS_TAG],
		})
		.input(RejectRefundTransactionSchema)
		.output(RefundTransactionSchema),

	post: oc
		.route({
			method: "POST",
			path: "/refund-transactions/{id}/post",
			summary: "Post approved refund and create reversal",
			tags: [REFUND_TRANSACTIONS_TAG],
		})
		.input(PostRefundTransactionSchema)
		.output(RefundTransactionSchema),
} as const

export type RefundTransactionsContract = typeof refundTransactionsContract
