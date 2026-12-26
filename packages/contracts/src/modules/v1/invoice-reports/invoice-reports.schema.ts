import { z } from "zod"

import { SalesChannelSchema } from "../sales-invoice-official-receipt/sales-invoice-official-receipt.schema.js"

const day = z
	.string()
	.regex(/^\d{4}-\d{2}-\d{2}$/)
	.refine(value => {
		const date = new Date(`${value}T00:00:00Z`)
		return (
			!value.startsWith("0000-") &&
			Number.isFinite(date.getTime()) &&
			date.toISOString().slice(0, 10) === value
		)
	}, "Enter a real calendar date.")
const money = z.string().regex(/^\d+\.\d{2}$/)
export const InvoiceReportStatusSchema = z.enum([
	"draft",
	"posted",
	"paid",
	"partially_paid",
	"voided",
	"refunded",
	"cancelled",
])
export const InvoiceReportDeliverySchema = z.enum([
	"not_sent",
	"pending",
	"sent",
	"failed",
	"unknown",
])
const reportSalesChannel = SalesChannelSchema.or(z.literal("unclassified"))
const count = z.number().int().nonnegative()
export const InvoiceReportInputSchema = z
	.object({
		from: day,
		to: day,
		branchId: z.number().int().positive().optional(),
		status: InvoiceReportStatusSchema.optional(),
		deliveryStatus: InvoiceReportDeliverySchema.optional(),
		salesChannel: reportSalesChannel.optional(),
		search: z.string().trim().max(100).optional(),
		ownBillingOnly: z.boolean().optional(),
	})
	.strict()
	.superRefine((value, ctx) => {
		const duration =
			(Date.parse(`${value.to}T00:00:00Z`) - Date.parse(`${value.from}T00:00:00Z`)) / 86400000 + 1
		if (duration < 1 || duration > 366)
			ctx.addIssue({
				code: "custom",
				path: ["to"],
				message: "Select a period of 1 to 366 calendar days.",
			})
	})
export const InvoiceReportRowSchema = z.object({
	id: z.number().int().positive(),
	invoiceNo: z.string(),
	issueDate: day,
	branchId: z.number().int().positive().nullable(),
	branchName: z.string().nullable(),
	customerName: z.string().nullable(),
	status: InvoiceReportStatusSchema,
	deliveryStatus: InvoiceReportDeliverySchema,
	salesChannel: reportSalesChannel.optional(),
	originalAmount: money,
	creditAmount: money,
	netAmount: money,
	outstanding: money,
	tenderRefunds: money,
	includedInTotals: z.boolean(),
})
export const InvoiceReportTotalsSchema = z.object({
	recordCount: z.number().int().nonnegative(),
	issuedCount: z.number().int().nonnegative(),
	draftCount: z.number().int().nonnegative(),
	voidedCount: z.number().int().nonnegative(),
	cancelledCount: z.number().int().nonnegative(),
	originalInvoiced: money,
	credits: money,
	netInvoiced: money,
	outstanding: money,
	tenderRefunds: money,
})
const invoiceReportAnalytics = z.object({
	appliedPayments: money.describe(
		"Settled amount on the selected invoices, including withholding."
	),
	fullySettledCount: z.number().int().nonnegative(),
	openBalanceCount: z.number().int().nonnegative(),
	salesChannels: z
		.array(z.object({ salesChannel: reportSalesChannel, issuedCount: count, netInvoiced: money }))
		.max(3)
		.optional(),
	delivery: z
		.object({
			emailSent: count,
			emailPending: count,
			emailFailed: count,
			received: count,
			qrViewed: count,
			invoiceViewed: count.optional(),
		})
		.optional(),
	daily: z
		.array(
			z.object({
				issueDate: day,
				netInvoiced: money,
				appliedPayments: money,
				issuedCount: z.number().int().positive(),
			})
		)
		.max(366)
		.describe("Current net sales and settlement grouped by invoice issue date."),
	topCustomers: z
		.array(
			z.object({
				customerName: z.string().nullable(),
				netInvoiced: money,
				issuedCount: z.number().int().positive(),
			})
		)
		.max(5)
		.optional()
		.describe("The customers with the highest net sales, highest first."),
})
export const InvoiceReportOverviewSchema = z.object({
	ownBillingAvailable: z.boolean().optional(),
	generatedAt: z.string().datetime(),
	totals: InvoiceReportTotalsSchema,
	analytics: invoiceReportAnalytics.optional(),
	rows: z.array(InvoiceReportRowSchema).max(100),
	rowLimit: z.number().int().positive().max(100),
	truncated: z.boolean(),
})
export const InvoiceReportCsvSchema = z.object({
	fileName: z.string(),
	mimeType: z.literal("text/csv"),
	bodyBase64: z.string(),
	rowCount: z.number().int().nonnegative().max(10000),
})
