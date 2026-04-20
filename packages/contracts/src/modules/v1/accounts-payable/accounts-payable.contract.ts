import { oc } from "@orpc/contract"
import { z } from "zod"

import {
	ApInvoiceIdSchema,
	ApInvoiceSchema,
	CreateApInvoiceSchema,
	ListApInvoicesSchema,
	RecordApPaymentSchema,
	SetApInvoiceStatusSchema,
	UpdateApInvoiceSchema,
} from "./accounts-payable.schema.js"

const ACCOUNTS_PAYABLE_TAG = "Accounts Payable"

export const apInvoicesContract = {
	list: oc
		.route({
			method: "GET",
			path: "/accounts-payable/invoices",
			summary: "List AP invoices",
			tags: [ACCOUNTS_PAYABLE_TAG],
		})
		.input(ListApInvoicesSchema.optional())
		.output(z.array(ApInvoiceSchema)),

	get: oc
		.route({
			method: "GET",
			path: "/accounts-payable/invoices/{id}",
			summary: "Get AP invoice",
			tags: [ACCOUNTS_PAYABLE_TAG],
		})
		.input(ApInvoiceIdSchema)
		.output(ApInvoiceSchema),

	create: oc
		.route({
			method: "POST",
			path: "/accounts-payable/invoices",
			summary: "Create AP invoice",
			tags: [ACCOUNTS_PAYABLE_TAG],
		})
		.input(CreateApInvoiceSchema)
		.output(ApInvoiceSchema),

	update: oc
		.route({
			method: "PATCH",
			path: "/accounts-payable/invoices/{id}",
			summary: "Update AP invoice",
			tags: [ACCOUNTS_PAYABLE_TAG],
		})
		.input(UpdateApInvoiceSchema)
		.output(ApInvoiceSchema),

	setStatus: oc
		.route({
			method: "POST",
			path: "/accounts-payable/invoices/{id}/status",
			summary: "Change AP invoice status",
			tags: [ACCOUNTS_PAYABLE_TAG],
		})
		.input(SetApInvoiceStatusSchema)
		.output(ApInvoiceSchema),

	recordPayment: oc
		.route({
			method: "POST",
			path: "/accounts-payable/invoices/{id}/record-payment",
			summary: "Record AP invoice payment",
			tags: [ACCOUNTS_PAYABLE_TAG],
		})
		.input(RecordApPaymentSchema)
		.output(ApInvoiceSchema),

	delete: oc
		.route({
			method: "DELETE",
			path: "/accounts-payable/invoices/{id}",
			summary: "Delete AP invoice",
			tags: [ACCOUNTS_PAYABLE_TAG],
		})
		.input(ApInvoiceIdSchema)
		.output(z.object({ ok: z.boolean(), id: z.number() })),
} as const

export type ApInvoicesContract = typeof apInvoicesContract
