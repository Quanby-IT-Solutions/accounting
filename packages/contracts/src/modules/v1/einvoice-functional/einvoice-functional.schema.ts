import { z } from "zod"

export const SchemaStatusSchema = z.object({
	birFunctional: z.boolean(),
	unappliedReceipts: z.boolean(),
	commercialInvoice: z.boolean(),
})

export const StatutoryBookSchema = z.enum([
	"senior_citizen",
	"pwd",
	"national_athlete_coach",
	"solo_parent",
	"mov",
])

export const StatutoryBookQuerySchema = z.object({
	book: StatutoryBookSchema,
	from: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
	to: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
})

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
	prefix: z.string().trim().max(12).optional(),
	startNo: z.number().int().positive(),
	nextNo: z.number().int().positive(),
	endNo: z.number().int().positive(),
})

export const BranchSeriesSchema = z.object({
	id: z.number().int(),
	branchCode: z.string(),
	documentType: z.string(),
	prefix: z.string(),
	startNo: z.number().int(),
	nextNo: z.number().int(),
	endNo: z.number().int(),
})

export const SendBuyerInvoiceSchema = z.object({
	id: z.number().int().positive(),
})

export const BuyerDeliveryResultSchema = z.object({
	status: z.enum(["sent", "failed"]),
	expiresAt: z.string().nullable(),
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
