import { oc } from "@orpc/contract"
import { z } from "zod"

import {
	CreateAcknowledgementReceiptSchema,
	CreatePaymentSchema,
	ListPaymentsSchema,
	PaymentIdSchema,
	PaymentSchema,
	RecordQlegalPaymentSchema,
	ReversePaymentSchema,
	UpdateReconciliationSchema,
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

	acknowledge: oc
		.route({
			method: "POST",
			path: "/payments/acknowledgements",
			summary: "Record money received that is not applied to a sales invoice",
			tags: [PAYMENTS_TAG],
		})
		.input(CreateAcknowledgementReceiptSchema)
		.output(PaymentSchema),

	recordQlegalPayment: oc
		.route({
			method: "POST",
			path: "/payments/qlegal/payments",
			summary: "Record a QLegal payment against a sales invoice",
			tags: [PAYMENTS_TAG],
		})
		.input(RecordQlegalPaymentSchema)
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

	updateReconciliation: oc
		.route({
			method: "PATCH",
			path: "/payments/{id}/reconciliation",
			summary: "Update payment reconciliation status",
			tags: [PAYMENTS_TAG],
		})
		.input(UpdateReconciliationSchema)
		.output(PaymentSchema),
} as const

export const collectionsContract = {
	list: paymentsContract.list,
	get: paymentsContract.get,
	create: paymentsContract.create,
} as const

export type PaymentsContract = typeof paymentsContract
