import { oc } from "@orpc/contract"
import { z } from "zod"

import {
	BranchDirectorySchema,
	BranchRecordSchema,
	BranchSeriesSchema,
	BuyerDeliveryEventSchema,
	BuyerDeliveryResultSchema,
	BuyerShareLinkSchema,
	BuyerTokenSchema,
	DowntimeExportResultSchema,
	DowntimeExportSchema,
	DowntimeReportQuerySchema,
	DowntimeReportSchema,
	ManualInvoiceQuerySchema,
	ManualInvoiceRowSchema,
	NoticePdfSchema,
	OfflineBlockSchema,
	OfflineReconciliationSchema,
	PublicBuyerInvoiceSchema,
	PublicBuyerPdfSchema,
	RecordDowntimePaperResultSchema,
	RecordDowntimePaperSchema,
	ReserveOfflineBlockSchema,
	SaveBranchSchema,
	SaveBranchSeriesSchema,
	SchemaStatusSchema,
	SendBuyerInvoiceSchema,
	StatutoryBookQuerySchema,
	StatutoryBookRowSchema,
	SyncOfflineSerialResultSchema,
	SyncOfflineSerialSchema,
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
			summary: "List each branch invoice series and its last issued number",
			tags: [TAG],
		})
		.output(z.array(BranchSeriesSchema)),

	branchDirectory: oc
		.route({
			method: "GET",
			path: "/einvoice/branches",
			summary: "List taxpayer branches and their invoice series",
			tags: [TAG],
		})
		.output(BranchDirectorySchema),

	saveBranch: oc
		.route({
			method: "POST",
			path: "/einvoice/branches",
			summary: "Create or update a taxpayer branch",
			tags: [TAG],
		})
		.input(SaveBranchSchema)
		.output(BranchRecordSchema),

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

	createBuyerLink: oc
		.route({
			method: "POST",
			path: "/einvoice/buyer-link",
			summary: "Create a buyer invoice link independently of email",
			tags: [TAG],
		})
		.input(SendBuyerInvoiceSchema)
		.output(BuyerShareLinkSchema),

	buyerDeliveryHistory: oc
		.route({
			method: "GET",
			path: "/einvoice/buyer-delivery-history/{id}",
			summary: "Read recorded buyer invoice delivery attempts",
			tags: [TAG],
		})
		.input(SendBuyerInvoiceSchema)
		.output(z.array(BuyerDeliveryEventSchema)),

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
			summary: "Accept one offline draft and retain its server-assigned invoice number",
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
