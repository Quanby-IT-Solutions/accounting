import { oc } from "@orpc/contract"
import { z } from "zod"

import {
	CreateSalesInvoiceSchema,
	ListSalesInvoicesSchema,
	PostSalesInvoiceSchema,
	RecordSalesPaymentSchema,
	SalesInvoiceIdSchema,
	SalesInvoiceReceiptPreviewSchema,
	SalesInvoiceSchema,
	UpdateSalesInvoiceSchema,
} from "./sales-invoice-official-receipt.schema.js"

const SALES_INVOICE_TAG = "Sales Invoice / Official Receipt"

export const salesInvoicesContract = {
	list: oc
		.route({
			method: "GET",
			path: "/sales-invoice-official-receipt/invoices",
			summary: "List sales invoices and official receipts",
			tags: [SALES_INVOICE_TAG],
		})
		.input(ListSalesInvoicesSchema.optional())
		.output(z.array(SalesInvoiceSchema)),

	get: oc
		.route({
			method: "GET",
			path: "/sales-invoice-official-receipt/invoices/{id}",
			summary: "Get a sales invoice",
			tags: [SALES_INVOICE_TAG],
		})
		.input(SalesInvoiceIdSchema)
		.output(SalesInvoiceSchema),

	create: oc
		.route({
			method: "POST",
			path: "/sales-invoice-official-receipt/invoices",
			summary: "Create a draft sales invoice",
			tags: [SALES_INVOICE_TAG],
		})
		.input(CreateSalesInvoiceSchema)
		.output(SalesInvoiceSchema),

	update: oc
		.route({
			method: "PATCH",
			path: "/sales-invoice-official-receipt/invoices/{id}",
			summary: "Update a draft sales invoice",
			tags: [SALES_INVOICE_TAG],
		})
		.input(UpdateSalesInvoiceSchema)
		.output(SalesInvoiceSchema),

	post: oc
		.route({
			method: "POST",
			path: "/sales-invoice-official-receipt/invoices/{id}/post",
			summary: "Post/finalize a sales invoice",
			tags: [SALES_INVOICE_TAG],
		})
		.input(PostSalesInvoiceSchema)
		.output(SalesInvoiceSchema),

	recordPayment: oc
		.route({
			method: "POST",
			path: "/sales-invoice-official-receipt/invoices/{id}/payments",
			summary: "Record payment for a posted sales invoice",
			tags: [SALES_INVOICE_TAG],
		})
		.input(RecordSalesPaymentSchema)
		.output(SalesInvoiceSchema),

	preview: oc
		.route({
			method: "GET",
			path: "/sales-invoice-official-receipt/invoices/{id}/preview",
			summary: "Get sales invoice / official receipt preview payload",
			tags: [SALES_INVOICE_TAG],
		})
		.input(SalesInvoiceIdSchema)
		.output(SalesInvoiceReceiptPreviewSchema),
} as const

export type SalesInvoicesContract = typeof salesInvoicesContract
