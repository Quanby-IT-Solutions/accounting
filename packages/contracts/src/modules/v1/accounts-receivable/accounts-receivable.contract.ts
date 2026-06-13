import { oc } from "@orpc/contract"
import { z } from "zod"

import {
	ArAgingSummaryRowSchema,
	ArCreditMemoSchema,
	ArInvoiceIdSchema,
	ArInvoiceSchema,
	CreateArCreditMemoSchema,
	CreateArInvoiceSchema,
	ListArCreditMemosSchema,
	ListArInvoicesSchema,
	RecordArPaymentSchema,
	SetArInvoiceStatusSchema,
	UpdateArInvoiceSchema,
} from "./accounts-receivable.schema.js"

const ACCOUNTS_RECEIVABLE_TAG = "Accounts Receivable"

export const arInvoicesContract = {
	list: oc
		.route({
			method: "GET",
			path: "/accounts-receivable/invoices",
			summary: "List AR invoices",
			tags: [ACCOUNTS_RECEIVABLE_TAG],
		})
		.input(ListArInvoicesSchema.optional())
		.output(z.array(ArInvoiceSchema)),

	get: oc
		.route({
			method: "GET",
			path: "/accounts-receivable/invoices/{id}",
			summary: "Get AR invoice",
			tags: [ACCOUNTS_RECEIVABLE_TAG],
		})
		.input(ArInvoiceIdSchema)
		.output(ArInvoiceSchema),

	create: oc
		.route({
			method: "POST",
			path: "/accounts-receivable/invoices",
			summary: "Create AR invoice",
			tags: [ACCOUNTS_RECEIVABLE_TAG],
		})
		.input(CreateArInvoiceSchema)
		.output(ArInvoiceSchema),

	update: oc
		.route({
			method: "PATCH",
			path: "/accounts-receivable/invoices/{id}",
			summary: "Update AR invoice",
			tags: [ACCOUNTS_RECEIVABLE_TAG],
		})
		.input(UpdateArInvoiceSchema)
		.output(ArInvoiceSchema),

	setStatus: oc
		.route({
			method: "POST",
			path: "/accounts-receivable/invoices/{id}/status",
			summary: "Change AR invoice status",
			tags: [ACCOUNTS_RECEIVABLE_TAG],
		})
		.input(SetArInvoiceStatusSchema)
		.output(ArInvoiceSchema),

	recordPayment: oc
		.route({
			method: "POST",
			path: "/accounts-receivable/invoices/{id}/record-payment",
			summary: "Record AR invoice payment",
			tags: [ACCOUNTS_RECEIVABLE_TAG],
		})
		.input(RecordArPaymentSchema)
		.output(ArInvoiceSchema),

	delete: oc
		.route({
			method: "DELETE",
			path: "/accounts-receivable/invoices/{id}",
			summary: "Delete AR invoice",
			tags: [ACCOUNTS_RECEIVABLE_TAG],
		})
		.input(ArInvoiceIdSchema)
		.output(z.object({ ok: z.boolean(), id: z.number() })),

	listCreditMemos: oc
		.route({
			method: "GET",
			path: "/accounts-receivable/credit-memos",
			summary: "List AR credit memos",
			tags: [ACCOUNTS_RECEIVABLE_TAG],
		})
		.input(ListArCreditMemosSchema.optional())
		.output(z.array(ArCreditMemoSchema)),

	createCreditMemo: oc
		.route({
			method: "POST",
			path: "/accounts-receivable/credit-memos",
			summary: "Create and apply AR credit memo",
			tags: [ACCOUNTS_RECEIVABLE_TAG],
		})
		.input(CreateArCreditMemoSchema)
		.output(ArCreditMemoSchema),

	agingSummary: oc
		.route({
			method: "GET",
			path: "/accounts-receivable/aging-summary",
			summary: "Get AR aging summary",
			tags: [ACCOUNTS_RECEIVABLE_TAG],
		})
		.input(z.object({}).optional())
		.output(z.array(ArAgingSummaryRowSchema)),
} as const

export type ArInvoicesContract = typeof arInvoicesContract
