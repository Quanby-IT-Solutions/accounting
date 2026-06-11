import { oc } from "@orpc/contract"
import { z } from "zod"

import {
	ApproveVoidTransactionSchema,
	ListVoidTransactionsSchema,
	PostVoidTransactionSchema,
	RejectVoidTransactionSchema,
	RequestVoidTransactionSchema,
	UpdateVoidTransactionSchema,
	VoidTransactionIdSchema,
	VoidTransactionSchema,
} from "./void-transactions.schema.js"

const VOID_TRANSACTIONS_TAG = "Void Transactions"

export const voidTransactionsContract = {
	list: oc
		.route({ method: "GET", path: "/void-transactions", summary: "List void transactions", tags: [VOID_TRANSACTIONS_TAG] })
		.input(ListVoidTransactionsSchema.optional())
		.output(z.array(VoidTransactionSchema)),

	get: oc
		.route({ method: "GET", path: "/void-transactions/{id}", summary: "Get void transaction detail", tags: [VOID_TRANSACTIONS_TAG] })
		.input(VoidTransactionIdSchema)
		.output(VoidTransactionSchema),

	request: oc
		.route({ method: "POST", path: "/void-transactions", summary: "Request a void transaction", tags: [VOID_TRANSACTIONS_TAG] })
		.input(RequestVoidTransactionSchema)
		.output(VoidTransactionSchema),

	update: oc
		.route({ method: "PATCH", path: "/void-transactions/{id}", summary: "Update a pending void request", tags: [VOID_TRANSACTIONS_TAG] })
		.input(UpdateVoidTransactionSchema)
		.output(VoidTransactionSchema),

	approve: oc
		.route({ method: "POST", path: "/void-transactions/{id}/approve", summary: "Approve void request", tags: [VOID_TRANSACTIONS_TAG] })
		.input(ApproveVoidTransactionSchema)
		.output(VoidTransactionSchema),

	reject: oc
		.route({ method: "POST", path: "/void-transactions/{id}/reject", summary: "Reject void request", tags: [VOID_TRANSACTIONS_TAG] })
		.input(RejectVoidTransactionSchema)
		.output(VoidTransactionSchema),

	post: oc
		.route({ method: "POST", path: "/void-transactions/{id}/post", summary: "Post approved void and create reversal", tags: [VOID_TRANSACTIONS_TAG] })
		.input(PostVoidTransactionSchema)
		.output(VoidTransactionSchema),
} as const

export type VoidTransactionsContract = typeof voidTransactionsContract
