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
	GetBuyerShareSchema,
	LocalArchiveChecksInputSchema,
	LocalArchiveChecksSchema,
	ManualInvoiceQuerySchema,
	ManualInvoiceRowSchema,
	NoticePdfSchema,
	OfflineBlockSchema,
	OfflineIssuedInvoiceResultSchema,
	OfflineNumberReservationQuerySchema,
	OfflineNumberReservationSchema,
	OfflineReconciliationSchema,
	PrintedInvoiceQrSchema,
	PublicBuyerInvoiceInputSchema,
	PublicBuyerInvoiceSchema,
	PublicBuyerPdfSchema,
	RecordDowntimePaperResultSchema,
	RecordDowntimePaperSchema,
	ReserveOfflineBlockSchema,
	ReserveOfflineNumbersSchema,
	SaveBranchSchema,
	SaveBranchSeriesSchema,
	SchemaStatusSchema,
	SendBuyerInvoiceSchema,
	SyncOfflineIssuedInvoiceSchema,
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

	// RON-340: off unless OFFLINE_NUMBER_RESERVATION_ENABLED=true (409 gate, as today).
	reserveOfflineNumbers: oc
		.route({
			method: "POST",
			path: "/einvoice/offline-number-reservations",
			summary: "Reserve a block of official invoice numbers for this device and branch",
			tags: [TAG],
		})
		.input(ReserveOfflineNumbersSchema)
		.output(OfflineNumberReservationSchema),

	offlineNumberReservations: oc
		.route({
			method: "GET",
			path: "/einvoice/offline-number-reservations",
			summary: "List this user's reserved number blocks for a device in the branch workspace",
			tags: [TAG],
		})
		.input(OfflineNumberReservationQuerySchema)
		.output(z.array(OfflineNumberReservationSchema)),

	// RON-342: off unless OFFLINE_NUMBER_RESERVATION_ENABLED=true (409 gate, as today).
	syncOfflineIssuedInvoice: oc
		.route({
			method: "POST",
			path: "/einvoice/offline-issued-invoices",
			summary: "Record an invoice this device issued offline with a reserved number",
			tags: [TAG],
		})
		.input(SyncOfflineIssuedInvoiceSchema)
		.output(OfflineIssuedInvoiceResultSchema),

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
			summary: "Read buyer invoice delivery and sharing history",
			tags: [TAG],
		})
		.input(SendBuyerInvoiceSchema)
		.output(z.array(BuyerDeliveryEventSchema)),

	getBuyerShare: oc
		.route({
			method: "GET",
			path: "/einvoice/buyer-shares/{id}/{shareId}",
			summary: "Reveal an active buyer invoice share",
			tags: [TAG],
		})
		.input(GetBuyerShareSchema)
		.output(BuyerShareLinkSchema.nullable()),

	printedInvoiceQr: oc
		.route({
			method: "GET",
			path: "/einvoice/printed-qr/{id}",
			summary: "Read the public address printed on an issued invoice",
			tags: [TAG],
		})
		.input(SendBuyerInvoiceSchema)
		.output(PrintedInvoiceQrSchema),

	publicInvoice: oc
		.route({
			method: "GET",
			path: "/einvoice/buyer/{token}",
			summary: "View an invoice with a buyer link",
			tags: [TAG],
		})
		.input(PublicBuyerInvoiceInputSchema)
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

	// RON-365: never reads EIS data; certification checks stay in birEis.
	localArchiveChecks: oc
		.route({
			method: "GET",
			path: "/einvoice/local-archive-checks",
			summary: "Check issued invoices against their saved archives",
			tags: [TAG],
		})
		.input(LocalArchiveChecksInputSchema)
		.output(LocalArchiveChecksSchema),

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
