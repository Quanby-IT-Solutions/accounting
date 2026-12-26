import { z } from "zod"

import { MAX_INVOICE_SERIAL } from "../../../receipt-template.js"
import { BranchDirectoryRequestSchema } from "../branch-requests/branch-requests.schema.js"

export const SchemaStatusSchema = z.object({
	birFunctional: z.boolean(),
	unappliedReceipts: z.boolean(),
	commercialInvoice: z.boolean(),
	branchSeries: z.boolean(),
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

/**
 * RON-340: a phone reserves a fixed block of official invoice numbers for the
 * workspace's concrete branch while online. The branch comes from the session
 * workspace, never the body; the size is the server's. `requestId` makes the
 * request idempotent (send it as the Idempotency-Key too).
 */
export const OFFLINE_RESERVATION_DOCUMENT_TYPES = [
	"sales_invoice",
	"service_invoice",
	"commercial_invoice",
] as const

const OfflineDeviceIdSchema = z
	.string()
	.trim()
	.regex(/^[A-Za-z0-9_-]{4,64}$/)

export const ReserveOfflineNumbersSchema = z.object({
	requestId: z.uuid(),
	deviceId: OfflineDeviceIdSchema,
	documentType: z.enum(OFFLINE_RESERVATION_DOCUMENT_TYPES).default("sales_invoice"),
})

export const OfflineNumberReservationQuerySchema = z.object({
	deviceId: OfflineDeviceIdSchema,
})

export const OfflineReservedNumberSchema = z.object({
	seriesNumber: z.number().int().positive(),
	/** The official number exactly as it prints (prefix and leading zeros kept). */
	invoiceNo: z.string(),
	/** "unused" until an invoice takes it; "used" afterwards. Never reissued. */
	status: z.string(),
	salesInvoiceId: z.number().int().nullable(),
})

export const OfflineNumberReservationSchema = z.object({
	id: z.number().int().positive(),
	requestId: z.string(),
	deviceId: z.string(),
	branchId: z.number().int().positive(),
	branchCode: z.string(),
	seriesCode: z.string(),
	documentType: z.string(),
	startNo: z.number().int().positive(),
	endNo: z.number().int().positive(),
	size: z.number().int().positive(),
	unused: z.number().int().nonnegative(),
	numbers: z.array(OfflineReservedNumberSchema),
	reservedAt: z.string(),
	/** True when this answer repeats an earlier reservation for the same requestId. */
	replayed: z.boolean(),
})

/**
 * RON-342: a phone syncs an invoice it already issued and printed offline with
 * one of its reserved numbers. Off unless OFFLINE_NUMBER_RESERVATION_ENABLED=true
 * (the unchanged 409 gate otherwise). The branch is the session workspace's
 * concrete branch; the number must be unused in a block this user reserved for
 * this device and branch. `operationId` makes the request idempotent (send it as
 * the Idempotency-Key too): the same operation is recorded once.
 */
const PrintedMoneySchema = z.string().regex(/^\d{1,14}(?:\.\d{1,2})?$/)

/** The figures the phone printed (field names of its OfflineTotals port). */
export const OfflinePrintedTotalsSchema = z.object({
	grossAmount: PrintedMoneySchema,
	discountAmount: PrintedMoneySchema,
	vatableAmount: PrintedMoneySchema,
	vatExemptAmount: PrintedMoneySchema,
	zeroRatedAmount: PrintedMoneySchema,
	outputVatAmount: PrintedMoneySchema,
	netAmount: PrintedMoneySchema,
	statutoryDiscountAmount: PrintedMoneySchema,
	withholdingTax: PrintedMoneySchema,
	amountDue: PrintedMoneySchema,
	lines: z
		.array(
			z.object({
				lineNo: z.number().int().positive(),
				grossAmount: PrintedMoneySchema,
				discountAmount: PrintedMoneySchema,
				vatAmount: PrintedMoneySchema,
				netAmount: PrintedMoneySchema,
			})
		)
		.max(500),
})

export const SyncOfflineIssuedInvoiceSchema = z.object({
	operationId: z.uuid(),
	deviceId: OfflineDeviceIdSchema,
	/** The reservation (block) id from reserveOfflineNumbers. */
	reservationId: z.number().int().positive(),
	seriesNumber: z.number().int().positive(),
	/** The official number exactly as printed (prefix and leading zeros kept). */
	invoiceNo: z.string().trim().min(1).max(40),
	/** The Asia/Manila date printed on the invoice; it becomes the invoice date. */
	issuedDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
	/** The device clock when it issued (UTC). Provenance only, never trusted. */
	deviceIssuedAt: z.string().regex(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,3})?Z$/),
	printedTotals: OfflinePrintedTotalsSchema,
	/** The invoice body as for salesInvoices.create; company, cashier and number are the server's. */
	payload: z.record(z.string(), z.unknown()),
})

export const OFFLINE_ISSUE_REVIEW_REASONS = [
	"totals_mismatch",
	"device_date_mismatch",
	"posting_failed",
] as const

export const OfflineIssuedInvoiceResultSchema = z.object({
	operationId: z.string(),
	invoiceId: z.number().int().positive(),
	invoiceNo: z.string(),
	reservationId: z.number().int().positive(),
	seriesNumber: z.number().int().positive(),
	issuedDate: z.string(),
	/** The invoice's status now (posted, paid, or draft when posting failed). */
	status: z.string(),
	/** True once the invoice is posted (issued) on the server. */
	issued: z.boolean(),
	totalsMatch: z.boolean(),
	mismatches: z.array(
		z.object({
			field: z.string(),
			lineNo: z.number().int().positive().nullable(),
			printed: z.string().nullable(),
			server: z.string().nullable(),
		})
	),
	/** The server's figures, in the shape of printedTotals. */
	serverTotals: OfflinePrintedTotalsSchema,
	reviewRequired: z.boolean(),
	reviewReasons: z.array(z.enum(OFFLINE_ISSUE_REVIEW_REASONS)),
	postingError: z.string().nullable(),
	receivedAt: z.string(),
	/** True when this answer repeats an earlier sync of the same operation. */
	replayed: z.boolean(),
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
	/** Additive (SET-5): `is_active` and status `active`. */
	isActive: z.boolean().optional(),
})

export const BranchDirectorySchema = z.object({
	ready: z.boolean(),
	canWrite: z.boolean(),
	/** Additive: new branches and registration changes go through a branch request. */
	approvalRequired: z.boolean().optional(),
	/** Additive: open branch requests, for the administrator who can send them. */
	requests: z.array(BranchDirectoryRequestSchema).optional(),
	/** Additive: the invoice type a branch without numbering starts with, for its administrator. */
	newSeries: z
		.object({
			documentType: z.enum(["sales_invoice", "service_invoice", "commercial_invoice"]),
		})
		.optional(),
	/** Additive: how many digits the company prints in an invoice number. */
	invoiceNumberDigits: z.number().int().optional(),
	actorBranchId: z.number().int().nullable(),
	branches: z.array(BranchRecordSchema),
	series: z.array(BranchSeriesSchema),
})

export const SendBuyerInvoiceSchema = z.object({
	id: z.number().int().positive(),
})

export const BuyerShareLinkSchema = z.object({
	buyerUrl: z.url(),
	buyerQrUrl: z.url().optional(),
	expiresAt: z.string(),
	invoiceNo: z.string(),
})

export const GetBuyerShareSchema = SendBuyerInvoiceSchema.extend({
	shareId: z.number().int().positive(),
})

/** The public address printed on an issued invoice; null until a buyer can open it. */
export const PrintedInvoiceQrSchema = z.object({ url: z.url().nullable() })

export const BuyerDeliveryResultSchema = z.object({
	status: z.enum(["pending", "sent", "failed"]),
	expiresAt: z.string().nullable(),
})

const textWithoutBuyerAccess = (maximumLength: number) =>
	z
		.string()
		.min(1)
		.max(maximumLength)
		.refine(value => !/\/buyer-invoice\/[\w-]{20,}/i.test(value))

export const BuyerEmailMessageSchema = z.object({
	subject: textWithoutBuyerAccess(240),
	body: textWithoutBuyerAccess(1500),
	attachmentName: textWithoutBuyerAccess(255),
})

export const BuyerDeliveryEventSchema = z.object({
	id: z.number().int().positive(),
	status: z.enum(["pending", "sent", "received", "failed", "unknown", "accessed", "created"]),
	occurredAt: z.string(),
	attemptId: z.number().int().positive().nullable(),
	channel: z.enum(["smtp", "provider", "unknown", "email-link", "link", "qr", "link-or-qr"]),
	format: z.enum(["html", "pdf"]).optional(),
	firstOpenedAt: z.string().nullable().optional(),
	expiresAt: z.iso.datetime().optional(),
	canReveal: z.boolean().optional(),
	recipient: z.string().nullable(),
	messageId: z.string().nullable(),
	emailMessage: BuyerEmailMessageSchema.optional(),
	errorCategory: z
		.enum(["validation", "configuration", "preparation", "render", "transport", "unknown"])
		.nullable(),
})

export const BuyerTokenSchema = z.object({
	token: z.string().trim().min(20).max(128),
})

export const PublicBuyerInvoiceInputSchema = BuyerTokenSchema.extend({
	metadataOnly: z.boolean().optional(),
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
			offlineReference: z.string().nullable().optional(),
			finalNumber: z.string().nullable(),
			offlineCreatedAt: z.string().nullable(),
			syncedAt: z.string().nullable(),
			deviceId: z.string().nullable(),
			status: z.string(),
			renumberedAt: z.string().nullable(),
			reason: z.string().nullable(),
			reviewReasons: z.array(z.string()).optional(),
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

// RON-365: issued invoices checked against their own saved archive. The
// retained certification checks stay with `birEis.reconciliation`.
export const LocalArchiveIssueSchema = z.enum([
	"LOCAL_ARCHIVE_MISSING",
	"LOCAL_ARCHIVE_INVALID",
	"LOCAL_ARCHIVE_NUMBER_MISMATCH",
	"LOCAL_ARCHIVE_AMOUNT_MISMATCH",
	"LOCAL_ARCHIVE_INCOMPLETE",
])

export const LocalArchiveChecksInputSchema = z
	.object({
		afterInvoiceId: z.number().int().positive().max(2_147_483_647).optional(),
		limit: z.number().int().min(1).max(50).default(25),
	})
	.strict()

export const LocalArchiveChecksSchema = z.object({
	generatedAt: z.iso.datetime(),
	rows: z
		.array(
			z
				.object({
					invoiceId: z.number().int().positive(),
					invoiceNo: z.string().nullable(),
					invoiceStatus: z.string(),
					issues: z.array(LocalArchiveIssueSchema),
				})
				.strict()
		)
		.max(50),
	hasMore: z.boolean(),
	nextAfterInvoiceId: z.number().int().positive().nullable(),
})
