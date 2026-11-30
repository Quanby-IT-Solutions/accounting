import { oc } from "@orpc/contract"
import { z } from "zod"

import {
	BranchSeriesSchema,
	BuyerDeliveryResultSchema,
	BuyerTokenSchema,
	ManualInvoiceQuerySchema,
	ManualInvoiceRowSchema,
	OfflineBlockSchema,
	DowntimeExportResultSchema,
	DowntimeExportSchema,
	DowntimeReportQuerySchema,
	DowntimeReportSchema,
	NoticePdfSchema,
	OfflineReconciliationSchema,
	PublicBuyerInvoiceSchema,
	PublicBuyerPdfSchema,
	RecordDowntimePaperResultSchema,
	RecordDowntimePaperSchema,
	ReserveOfflineBlockSchema,
	SyncOfflineSerialResultSchema,
	SyncOfflineSerialSchema,
	SaveBranchSeriesSchema,
	SchemaStatusSchema,
	SendBuyerInvoiceSchema,
	StatutoryBookQuerySchema,
	StatutoryBookRowSchema,
} from "./einvoice-functional.schema.js"

const TAG = "E-invoice"

export const einvoiceFunctionalContract = {
	schemaStatus: oc
		.route({
			method: "GET",
			path: "/einvoice/schema-status",
			summary: "Whether the pending BIR migrations are applied",
			tags: [TAG],
		})
		.output(SchemaStatusSchema),

	statutoryBook: oc
		.route({
			method: "GET",
			path: "/einvoice/statutory-books",
			summary: "Statutory beneficiary sales book",
			tags: [TAG],
		})
		.input(StatutoryBookQuerySchema)
		.output(z.array(StatutoryBookRowSchema)),

	manualInvoices: oc
		.route({
			method: "GET",
			path: "/einvoice/manual-invoices",
			summary: "Manual invoices issued during downtime",
			tags: [TAG],
		})
		.input(ManualInvoiceQuerySchema.optional())
		.output(z.array(ManualInvoiceRowSchema)),

	reserveOfflineBlock: oc
		.route({
			method: "POST",
			path: "/einvoice/offline-blocks",
			summary: "Reserve official invoice numbers for an offline device",
			tags: [TAG],
		})
		.input(ReserveOfflineBlockSchema)
		.output(OfflineBlockSchema),

	offlineBlocks: oc
		.route({
			method: "GET",
			path: "/einvoice/offline-blocks",
			summary: "List reserved official number blocks and unused numbers",
			tags: [TAG],
		})
		.output(z.array(OfflineBlockSchema)),

	saveBranchSeries: oc
		.route({
			method: "POST",
			path: "/einvoice/branch-series",
			summary: "Save an invoice series for one branch",
			tags: [TAG],
		})
		.input(SaveBranchSeriesSchema)
		.output(BranchSeriesSchema),

	branchSeries: oc
		.route({
			method: "GET",
			path: "/einvoice/branch-series",
			summary: "List branch invoice series",
			tags: [TAG],
		})
		.output(z.array(BranchSeriesSchema)),

	sendReceipt: oc
		.route({
			method: "POST",
			path: "/einvoice/send-receipt",
			summary: "Email a payment receipt PDF to the buyer",
			tags: [TAG],
		})
		.input(SendBuyerInvoiceSchema)
		.output(BuyerDeliveryResultSchema),

	sendToBuyer: oc
		.route({
			method: "POST",
			path: "/einvoice/send",
			summary: "Email the invoice to the buyer",
			tags: [TAG],
		})
		.input(SendBuyerInvoiceSchema)
		.output(BuyerDeliveryResultSchema),

	publicInvoice: oc
		.route({
			method: "GET",
			path: "/einvoice/buyer/{token}",
			summary: "View an invoice with a buyer link",
			tags: [TAG],
		})
		.input(BuyerTokenSchema)
		.output(PublicBuyerInvoiceSchema),

	publicInvoicePdf: oc
		.route({
			method: "GET",
			path: "/einvoice/buyer/{token}/pdf",
			summary: "Download an invoice with a buyer link",
			tags: [TAG],
		})
		.input(BuyerTokenSchema)
		.output(PublicBuyerPdfSchema),

	syncOfflineSerial: oc
		.route({
			method: "POST",
			path: "/einvoice/offline-serial-sync",
			summary: "Accept one offline invoice and assign final serials by creation time",
			tags: [TAG],
		})
		.input(SyncOfflineSerialSchema)
		.output(SyncOfflineSerialResultSchema),

	offlineReconciliation: oc
		.route({
			method: "GET",
			path: "/einvoice/offline-reconciliation",
			summary: "List offline invoices and their final numbers",
			tags: [TAG],
		})
		.output(OfflineReconciliationSchema),

	offlineSyncNoticePdf: oc
		.route({
			method: "GET",
			path: "/einvoice/offline-sync-notices/{id}/pdf",
			summary: "Download an Offline Sync Adjustment Notice",
			tags: [TAG],
		})
		.input(NoticePdfSchema)
		.output(PublicBuyerPdfSchema),

	downtimeInvoices: oc
		.route({
			method: "GET",
			path: "/einvoice/downtime-invoices",
			summary: "Invoices issued during downtime, offline or on paper",
			tags: [TAG],
		})
		.input(DowntimeReportQuerySchema)
		.output(DowntimeReportSchema),

	downtimeInvoiceExport: oc
		.route({
			method: "GET",
			path: "/einvoice/downtime-invoices/export",
			summary: "Download the downtime invoice report",
			tags: [TAG],
		})
		.input(DowntimeExportSchema)
		.output(DowntimeExportResultSchema),

	recordDowntimePaperInvoice: oc
		.route({
			method: "POST",
			path: "/einvoice/downtime-paper-invoices",
			summary: "Record a paper invoice issued during downtime",
			tags: [TAG],
		})
		.input(RecordDowntimePaperSchema)
		.output(RecordDowntimePaperResultSchema),
}
