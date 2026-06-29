import { oc } from "@orpc/contract"
import { z } from "zod"

import {
	CreatePaymentSchema,
	ListPaymentsSchema,
	PaymentIdSchema,
	PaymentSchema,
	ReversePaymentSchema,
} from "./payments.schema.js"

const PAYMENTS_TAG = "Payments"

export const paymentsContract = {
	list: oc
		.route({
			method: "GET",
			path: "/payments",
			summary: "List payment records",
			tags: [PAYMENTS_TAG],
		})
		.input(ListPaymentsSchema.optional())
		.output(z.array(PaymentSchema)),

	get: oc
		.route({
			method: "GET",
			path: "/payments/{id}",
			summary: "Get payment detail",
			tags: [PAYMENTS_TAG],
		})
		.input(PaymentIdSchema)
		.output(PaymentSchema),

	create: oc
		.route({
			method: "POST",
			path: "/payments",
			summary: "Create a payment",
			tags: [PAYMENTS_TAG],
		})
		.input(CreatePaymentSchema)
		.output(PaymentSchema),

	reverse: oc
		.route({
			method: "POST",
			path: "/payments/{id}/reverse",
			summary: "Create a payment refund adjustment",
			tags: [PAYMENTS_TAG],
		})
		.input(ReversePaymentSchema)
		.output(PaymentSchema),
} as const

export type PaymentsContract = typeof paymentsContract
