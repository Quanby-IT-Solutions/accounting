import { z } from "zod"

import { MAX_INVOICE_SERIAL } from "../../../receipt-template.js"

export const SchemaStatusSchema = z.object({
	birFunctional: z.boolean(),
	unappliedReceipts: z.boolean(),
	commercialInvoice: z.boolean(),
	branchSeries: z.boolean(),
})

export const StatutoryBookSchema = z.enum([
	"senior_citizen",
	"pwd",
	"national_athlete_coach",
	"solo_parent",
	"mov",
])

const optionalBookDate = z
	.string()
	.regex(/^\d{4}-\d{2}-\d{2}$/)
	.optional()

function blankToUndefined(value: unknown) {
	if (typeof value !== "string") return value
	const trimmed = value.trim()
	return trimmed === "" ? undefined : trimmed
}

export const StatutoryBookQuerySchema = z.preprocess(
	value => {
		const record =
			value && typeof value === "object" && !Array.isArray(value)
				? (value as Record<string, unknown>)
				: {}
		return {
			book: record.book,
			from: blankToUndefined(record.from ?? record.dateFrom),
			to: blankToUndefined(record.to ?? record.dateTo),
		}
	},
	z.object({
		book: StatutoryBookSchema,
		from: optionalBookDate,
		to: optionalBookDate,
	})
)

export const StatutoryBookRowSchema = z.object({
	transactionDate: z.string(),
	beneficiaryName: z.string(),
	idNo: z.string(),
	tin: z.string().nullable(),
	invoiceNo: z.string(),
	grossSales: z.string(),
	vatExemptAmount: z.string(),
	discount: z.string(),
	net: z.string(),
})

export const ManualInvoiceQuerySchema = z.object({
	from: z
		.string()
		.regex(/^\d{4}-\d{2}-\d{2}$/)
		.optional(),
	to: z
		.string()
		.regex(/^\d{4}-\d{2}-\d{2}$/)
		.optional(),
})

export const ManualInvoiceRowSchema = z.object({
	id: z.number().int(),
	invoiceNo: z.string(),
	manualSerial: z.string(),
	downtimeReason: z.string().nullable(),
	downtimeFrom: z.string().nullable(),
	downtimeTo: z.string().nullable(),
	transactionDate: z.string().nullable(),
	status: z.string(),
	grossAmount: z.string(),
	netAmount: z.string(),
})

export const ReserveOfflineBlockSchema = z.object({
	deviceId: z
		.string()
		.trim()
		.regex(/^[A-Za-z0-9_-]{4,64}$/),
	branchCode: z.string().regex(/^\d{5}$/),
	documentType: z.enum([
		"sales_invoice",
		"service_invoice",
		"commercial_invoice",
		"void_adjustment",
		"cancelled_sale",
		"credit_memo",
		"refund_adjustment",
		"correction",
		"debit_memo",
		"offline_sync_adjustment",
	]),
	size: z.number().int().min(1).max(100),
})

export const OfflineBlockSchema = z.object({
	id: z.number().int(),
	deviceId: z.string(),
	branchCode: z.string(),
	documentType: z.string(),
	startNo: z.number().int(),
	endNo: z.number().int(),
	nextNo: z.number().int(),
	unused: z.number().int(),
})

export const SaveBranchSeriesSchema = z.object({
	branchCode: z.string().regex(/^(\d{3}|\d{5})$/),
	documentType: z.enum([
		"sales_invoice",
		"service_invoice",
		"commercial_invoice",
		"void_adjustment",
		"cancelled_sale",
		"credit_memo",
		"refund_adjustment",
		"correction",
		"debit_memo",
		"offline_sync_adjustment",
	]),
	prefix: z.string().trim().max(12).optional(),
	startNo: z.number().int().positive().max(MAX_INVOICE_SERIAL),
	nextNo: z
		.number()
		.int()
		.positive()
		.max(MAX_INVOICE_SERIAL + 1),
	endNo: z.number().int().positive().max(MAX_INVOICE_SERIAL),
	atpNo: z.string().trim().max(60).optional(),
	ptuNo: z.string().trim().max(60).optional(),
})

export const BranchSeriesSchema = z.object({
	id: z.number().int(),
	branchCode: z.string(),
	branchName: z.string(),
	documentType: z.string(),
	prefix: z.string(),
	startNo: z.number().int(),
	nextNo: z.number().int(),
	endNo: z.number().int(),
	lastIssued: z.number().int().nullable(),
	atpNo: z.string().nullable(),
	ptuNo: z.string().nullable(),
	source: z.enum(["company", "branch"]),
})

export const SaveBranchSchema = z.object({
	id: z.number().int().positive().optional(),
	code: z.string().regex(/^(\d{3}|\d{5})$/),
	name: z.string().trim().min(1).max(160),
	address: z.string().trim().min(1).max(300),
	tinBranchSuffix: z
		.string()
		.trim()
		.regex(/^\d{3,5}$/)
		.optional(),
})

export const BranchRecordSchema = z.object({
	id: z.number().int(),
	code: z.string(),
	name: z.string(),
	address: z.string(),
	tinBranchSuffix: z.string(),
	isHeadOffice: z.boolean(),
})

export const BranchDirectorySchema = z.object({
	ready: z.boolean(),
	canWrite: z.boolean(),
	actorBranchId: z.number().int().nullable(),
	branches: z.array(BranchRecordSchema),
	series: z.array(BranchSeriesSchema),
})

export const SendBuyerInvoiceSchema = z.object({
	id: z.number().int().positive(),
})

export const BuyerShareLinkSchema = z.object({
	buyerUrl: z.url(),
	expiresAt: z.string(),
	invoiceNo: z.string(),
})

export const BuyerDeliveryResultSchema = z.object({
	status: z.enum(["pending", "sent", "failed"]),
	expiresAt: z.string().nullable(),
})

export const BuyerDeliveryEventSchema = z.object({
	id: z.number().int().positive(),
	status: z.enum(["pending", "sent", "failed", "unknown"]),
	occurredAt: z.string(),
	attemptId: z.number().int().positive().nullable(),
	channel: z.enum(["smtp", "unknown"]),
	recipient: z.string().nullable(),
	messageId: z.string().nullable(),
	errorCategory: z
		.enum(["validation", "configuration", "preparation", "render", "transport", "unknown"])
		.nullable(),
})

export const BuyerTokenSchema = z.object({
	token: z.string().trim().min(20).max(128),
})

export const PublicBuyerInvoiceSchema = z.object({
	invoiceNo: z.string(),
	expiresAt: z.string(),
	html: z.string(),
})

export const PublicBuyerPdfSchema = z.object({
	filename: z.string(),
	pdfBase64: z.string(),
})

export const SyncOfflineSerialSchema = z.object({
	idempotencyKey: z.uuid(),
	provisionalNumber: z.number().int().positive(),
	deviceId: z
		.string()
		.trim()
		.regex(/^[A-Za-z0-9_-]{4,64}$/),
	createdAt: z.string().regex(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,3})?Z$/),
	lastCommonNumber: z.number().int().nonnegative(),
	offlineReference: z.string().trim().max(55).optional(),
	payload: z.record(z.string(), z.unknown()),
})

export const SyncOfflineSerialResultSchema = z.object({
	id: z.number().int().positive(),
	mutationId: z.string(),
	recordId: z.string(),
	referenceNo: z.string(),
	invoiceNo: z.string(),
	provisionalNumber: z.string(),
	finalNumber: z.string(),
	renumbered: z.boolean(),
	adjustmentDocumentNo: z.string().nullable(),
	adjustmentDocumentName: z.string().nullable(),
	syncedAt: z.string(),
	offlineReference: z.string().nullable(),
	offlineCreatedAt: z.string().nullable(),
})

export const OfflineReconciliationSchema = z.object({
	invoices: z.array(
		z.object({
			id: z.number().int(),
			invoiceNo: z.string().nullable(),
			provisionalNumber: z.string().nullable(),
			finalNumber: z.string().nullable(),
			offlineCreatedAt: z.string().nullable(),
			syncedAt: z.string().nullable(),
			deviceId: z.string().nullable(),
			status: z.string(),
			renumberedAt: z.string().nullable(),
			reason: z.string().nullable(),
		})
	),
	notices: z.array(
		z.object({
			id: z.number().int(),
			documentNo: z.string(),
			documentName: z.string(),
			salesInvoiceId: z.number().int().nullable(),
			provisionalNumber: z.string(),
			finalNumber: z.string().nullable(),
			offlineCreatedAt: z.string(),
			syncedAt: z.string(),
			reason: z.string(),
			deviceId: z.string(),
			userName: z.string().nullable(),
			outcome: z.string(),
		})
	),
})

export const NoticePdfSchema = z.object({
	id: z.number().int().positive(),
})

export const DowntimeReportQuerySchema = z.object({
	from: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
	to: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
	deviceOrUser: z.string().trim().max(120).optional(),
})

export const DowntimeInvoiceRowSchema = z.object({
	id: z.string(),
	source: z.enum(["offline", "paper"]),
	paperRecordId: z.number().int().positive().nullable().optional(),
	provisionalNumber: z.string(),
	finalNumber: z.string().nullable(),
	offlineCreatedAt: z.string(),
	syncedAt: z.string().nullable(),
	deviceId: z.string().nullable(),
	issuedBy: z.string().nullable(),
	userId: z.string().nullable(),
	customerName: z.string().nullable(),
	customerTin: z.string().nullable(),
	vatable: z.string(),
	vat: z.string(),
	exempt: z.string(),
	zeroRated: z.string(),
	total: z.string(),
	status: z.string(),
	noticeNumber: z.string().nullable(),
})

export const DowntimeReportSchema = z.object({
	reportName: z.string(),
	header: z.object({
		companyName: z.string(),
		tin: z.string(),
		address: z.string(),
		from: z.string(),
		to: z.string(),
		deviceOrUser: z.string().nullable().optional(),
		generatedAt: z.string(),
	}),
	rows: z.array(DowntimeInvoiceRowSchema),
	totals: z.object({
		count: z.number().int(),
		vatable: z.string(),
		vat: z.string(),
		exempt: z.string(),
		zeroRated: z.string(),
		total: z.string(),
	}),
})

export const DowntimeExportSchema = DowntimeReportQuerySchema.extend({
	format: z.enum(["csv", "pdf"]),
})

export const DowntimeExportResultSchema = z.object({
	filename: z.string(),
	contentType: z.string(),
	bodyBase64: z.string(),
})

export const RecordDowntimePaperSchema = z
	.object({
		bookletSerial: z
			.string()
			.trim()
			.min(1)
			.max(40)
			.regex(/^[A-Za-z0-9][A-Za-z0-9./-]*$/),
		issuedAt: z
			.string()
			.regex(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,3})?Z$/)
			.refine(value => {
				const time = new Date(value)
				return (
					Number.isFinite(time.getTime()) && time.toISOString().slice(0, 19) === value.slice(0, 19)
				)
			}, "Enter the actual UTC date/time printed on the paper invoice.")
			.optional(),
		issuedDate: z
			.string()
			.regex(/^\d{4}-\d{2}-\d{2}$/)
			.refine(value => {
				const date = new Date(`${value}T00:00:00Z`)
				return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value
			}, "Enter the original calendar date printed on the paper invoice.")
			.optional(),
		deviceId: z.string().trim().max(64).optional(),
		customerName: z.string().trim().max(160).optional(),
		customerTin: z.string().trim().max(40).optional(),
		details: z.string().trim().max(500).optional(),
		vatable: z.string().optional(),
		vat: z.string().optional(),
		exempt: z.string().optional(),
		zeroRated: z.string().optional(),
		total: z.string().optional(),
	})
	.refine(value => Boolean(value.issuedDate) !== Boolean(value.issuedAt), {
		message: "Provide the original paper date or its recorded UTC timestamp, not both.",
		path: ["issuedDate"],
	})

export const RecordDowntimePaperResultSchema = z.object({
	id: z.number().int(),
	bookletSerial: z.string(),
	total: z.string(),
})
