import { oc } from "@orpc/contract"
import { z } from "zod"

import {
	CreateSalesInvoiceSchema,
	GetReceiptTemplateSchema,
	InvoicePdfSchema,
	ListSalesInvoicesSchema,
	PostSalesInvoiceSchema,
	PreviewSalesInvoiceTotalsSchema,
	QlegalServiceInvoiceSchema,
	ReceiptTemplateSchema,
	RecordQlegalPlatformFeeSchema,
	RecordQlegalSalesInvoiceSchema,
	RecordQlegalServiceInvoiceSchema,
	RecordSalesInvoicePrintSchema,
	SalesInvoiceIdSchema,
	SalesInvoiceReceiptPreviewSchema,
	SalesInvoiceSchema,
	SalesInvoiceTotalsPreviewSchema,
	UpdateReceiptTemplateSchema,
	UpdateSalesInvoiceSchema,
	VatRemittanceReferencesSchema,
	VatRemittanceReferenceUpdateSchema,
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

	// DLV-3: a scanned invoice QR. Answers only whether this account can open
	// the invoice in its current workspace (the invoice grant is checked and a
	// refusal audited); the detail is then read with `get`.
	scanLookup: oc
		.route({
			method: "GET",
			path: "/sales-invoice-official-receipt/invoices/{id}/scan",
			summary: "Check a scanned invoice QR",
			tags: [SALES_INVOICE_TAG],
		})
		.input(SalesInvoiceIdSchema)
		.output(z.object({ id: z.number().int().positive() })),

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

	getVatRemittanceReferences: oc
		.route({
			method: "GET",
			path: "/sales-invoice-official-receipt/invoices/{id}/vat-remittance-references",
			summary: "Read the buyer's VAT remittance references",
			tags: [SALES_INVOICE_TAG],
		})
		.input(SalesInvoiceIdSchema)
		.output(VatRemittanceReferencesSchema),

	saveVatRemittanceReferences: oc
		.route({
			method: "PATCH",
			path: "/sales-invoice-official-receipt/invoices/{id}/vat-remittance-references",
			summary: "Record supporting buyer VAT remittance references",
			tags: [SALES_INVOICE_TAG],
		})
		.input(VatRemittanceReferenceUpdateSchema)
		.output(VatRemittanceReferencesSchema),

	recordQlegalPlatformFee: oc
		.route({
			method: "POST",
			path: "/sales-invoice-official-receipt/quanby-platform-fees",
			summary: "Record a Quanby platform fee sales invoice",
			tags: [SALES_INVOICE_TAG],
		})
		.input(RecordQlegalPlatformFeeSchema)
		.output(SalesInvoiceSchema),

	recordQlegalSalesInvoice: oc
		.route({
			method: "POST",
			path: "/sales-invoice-official-receipt/qlegal/sales-invoices",
			summary: "Create and post a QLegal sales invoice",
			tags: [SALES_INVOICE_TAG],
		})
		.input(RecordQlegalSalesInvoiceSchema)
		.output(SalesInvoiceSchema),

	recordQlegalServiceInvoice: oc
		.route({
			method: "POST",
			path: "/sales-invoice-official-receipt/qlegal/service-invoices",
			summary: "Create a VAT-exclusive QREDITS Service Invoice and save its PDF",
			tags: [SALES_INVOICE_TAG],
		})
		.input(RecordQlegalServiceInvoiceSchema)
		.output(QlegalServiceInvoiceSchema),

	getQlegalInvoicePdf: oc
		.route({
			method: "GET",
			path: "/sales-invoice-official-receipt/qlegal/service-invoices/{id}/pdf",
			summary: "Get a fresh download link for a saved QLegal invoice PDF",
			tags: [SALES_INVOICE_TAG],
		})
		.input(SalesInvoiceIdSchema)
		.output(InvoicePdfSchema),

	preview: oc
		.route({
			method: "GET",
			path: "/sales-invoice-official-receipt/invoices/{id}/preview",
			summary: "Get sales invoice / official receipt preview payload",
			tags: [SALES_INVOICE_TAG],
		})
		.input(SalesInvoiceIdSchema)
		.output(SalesInvoiceReceiptPreviewSchema),

	// INV-5: totals for an unsaved invoice; nothing is written.
	previewTotals: oc
		.route({
			method: "POST",
			path: "/sales-invoice-official-receipt/totals-preview",
			summary: "Preview the server's totals for an unsaved sales invoice",
			tags: [SALES_INVOICE_TAG],
		})
		.input(PreviewSalesInvoiceTotalsSchema)
		.output(SalesInvoiceTotalsPreviewSchema),

	recordPrint: oc
		.route({
			method: "POST",
			path: "/sales-invoice-official-receipt/invoices/{id}/print-events",
			summary: "Record a sales invoice print or export event",
			tags: [SALES_INVOICE_TAG],
		})
		.input(RecordSalesInvoicePrintSchema)
		.output(SalesInvoiceSchema),

	getTemplate: oc
		.route({
			method: "GET",
			path: "/sales-invoice-official-receipt/receipt-template/{companyId}",
			summary: "Get receipt template settings",
			tags: [SALES_INVOICE_TAG],
		})
		.input(GetReceiptTemplateSchema)
		.output(ReceiptTemplateSchema),

	updateTemplate: oc
		.route({
			method: "PUT",
			path: "/sales-invoice-official-receipt/receipt-template/{companyId}",
			summary: "Update receipt template settings",
			tags: [SALES_INVOICE_TAG],
		})
		.input(UpdateReceiptTemplateSchema)
		.output(ReceiptTemplateSchema),
} as const

export type SalesInvoicesContract = typeof salesInvoicesContract
