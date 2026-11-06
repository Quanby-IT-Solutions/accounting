import { oc } from "@orpc/contract"
import { z } from "zod"

import {
	ArAgingSummaryRowSchema,
	ArInvoiceIdSchema,
	ArInvoiceSchema,
	ListArInvoicesSchema,
} from "./accounts-receivable.schema.js"

const tags = ["Accounts Receivable"]
export const arInvoicesContract = {
	list: oc
		.route({
			method: "GET",
			path: "/accounts-receivable/sales-invoices",
			summary: "List issued canonical sales receivables",
			tags,
		})
		.input(ListArInvoicesSchema.optional())
		.output(z.array(ArInvoiceSchema)),
	get: oc
		.route({
			method: "GET",
			path: "/accounts-receivable/sales-invoices/{salesInvoiceId}",
			summary: "Get a canonical sales receivable",
			tags,
		})
		.input(ArInvoiceIdSchema)
		.output(ArInvoiceSchema),
	agingSummary: oc
		.route({
			method: "GET",
			path: "/accounts-receivable/aging-summary",
			summary: "Get canonical receivable aging",
			tags,
		})
		.input(ListArInvoicesSchema.optional())
		.output(z.array(ArAgingSummaryRowSchema)),
} as const
export type ArInvoicesContract = typeof arInvoicesContract
