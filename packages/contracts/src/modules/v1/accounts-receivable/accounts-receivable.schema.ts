import { z } from "zod"

import {
	InvoiceDocumentTypeSchema,
	SalesInvoiceLineSchema,
	SalesPaymentSchema,
	SalesTypeSchema,
} from "../sales-invoice-official-receipt/sales-invoice-official-receipt.schema.js"

const DateSchema = z.iso.date()
const MoneySchema = z.string().min(1)
export const arAgingBuckets = [
	"Current",
	"1-30 Days",
	"31-60 Days",
	"61-90 Days",
	"90+ Days",
] as const
export const ArAgingBucketSchema = z.enum(arAgingBuckets)
export const receivableStatuses = ["Open", "Partially Paid", "Paid", "Overdue"] as const
export const ReceivableStatusSchema = z.enum(receivableStatuses)

/** A projection of an issued sales invoice. IDs always belong to sales_invoice. */
export const ArInvoiceSchema = z.object({
	id: z.number().int().positive(),
	companyId: z.string(),
	branchId: z.number().int().positive().nullable(),
	customerId: z.number().int().positive().nullable(),
	invoiceNo: z.string().nullable(),
	primaryDocumentNo: z.string(),
	transactionNo: z.string(),
	documentType: InvoiceDocumentTypeSchema,
	salesType: SalesTypeSchema,
	recordOrigin: z.enum(["system_issued", "historical"]),
	sourceReference: z.string().nullable(),
	evidenceType: z.enum(["client_ledger_extract", "original_invoice"]).nullable(),
	customerName: z.string(),
	customerTin: z.string().nullable(),
	customerAddress: z.string().nullable(),
	transactionDate: DateSchema,
	invoiceDate: DateSchema,
	dueDate: DateSchema.nullable(),
	terms: z.string().nullable(),
	notes: z.string().nullable(),
	netAmount: MoneySchema,
	amountPaid: MoneySchema,
	adjustmentAmount: MoneySchema,
	effectiveAmount: MoneySchema,
	balanceDue: MoneySchema,
	customerCreditAmount: MoneySchema,
	status: z.enum(["posted", "partially_paid", "paid"]),
	paymentStatus: z.enum(["unpaid", "partially_paid", "paid"]),
	receivableStatus: ReceivableStatusSchema,
	daysOverdue: z.number().int().nonnegative(),
	agingBucket: ArAgingBucketSchema,
	createdAt: z.string(),
	updatedAt: z.string(),
	lineItems: z.array(SalesInvoiceLineSchema),
	payments: z.array(SalesPaymentSchema.extend({ status: z.enum(["posted", "refund"]) })),
})
export const ListArInvoicesSchema = z.object({
	search: z.string().optional(),
	paymentStatus: ArInvoiceSchema.shape.paymentStatus.optional(),
	receivableStatus: ReceivableStatusSchema.optional(),
	agingBucket: ArAgingBucketSchema.optional(),
	customerId: z.number().int().positive().optional(),
	branchId: z.number().int().positive().optional(),
	dateFrom: DateSchema.optional(),
	dateTo: DateSchema.optional(),
})
export const ArInvoiceIdSchema = z.object({ salesInvoiceId: z.number().int().positive() })
export const ArAgingSummaryRowSchema = z.object({
	bucket: ArAgingBucketSchema,
	count: z.number().int().nonnegative(),
	totalOutstanding: MoneySchema,
	invoices: z.array(ArInvoiceSchema),
})
export type ArInvoice = z.infer<typeof ArInvoiceSchema>
export type ArAgingBucket = z.infer<typeof ArAgingBucketSchema>
