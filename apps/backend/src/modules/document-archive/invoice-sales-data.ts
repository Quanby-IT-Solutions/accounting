import { z } from "zod"

import { parseInvoiceMoneyCents } from "@repo/contracts/invoice-calculation"
import { VatOnLocalSalesSummarySchema } from "@repo/contracts/src/modules/v1/sales-invoice-official-receipt/sales-invoice-official-receipt.schema"

import { philippineDateOnly } from "@/common/dates/philippine-business-date"

import { invoiceSnapshotHash } from "./invoice-qr-rendition"

const money = z.string().regex(/^\d+\.\d{2}$/)
const optionalMoney = money.nullable()
const nullableText = z.string().min(1).nullable()
const taxType = z.enum(["vatable", "vat_exempt", "zero_rated", "non_vat", "out_of_scope"])
const sha256 = z.string().regex(/^[a-f0-9]{64}$/)

const salesData = z.strictObject({
	format: z.literal("quanby-invoice-sales-data"),
	version: z.literal(1),
	birSubmission: z.literal(false),
	source: z.strictObject({ archiveDocumentId: z.uuid(), snapshotSha256: sha256 }),
	invoice: z.strictObject({
		number: z.string().min(1),
		kind: nullableText,
		date: z.iso.date(),
		dueDate: z.iso.date().nullable(),
		salesType: z.enum(["cash", "credit"]),
		taxTreatment: z.union([taxType, z.literal("mixed")]).nullable(),
		vatOnLocalSales: VatOnLocalSalesSummarySchema.optional(),
		currency: z.literal("PHP"),
	}),
	seller: z.strictObject({
		registeredName: z.string().min(1),
		tradeName: nullableText,
		tin: z.string().regex(/^\d{3}-?\d{3}-?\d{3}(?:-?(?:\d{3}|\d{5}))?$/),
		address: z.string().min(1),
		branchCode: nullableText,
		vatRegistrationType: z.enum(["vat", "non_vat", "unconfigured"]).nullable(),
		electronicInvoicePermitNumber: nullableText,
		permitToUseNumber: nullableText,
	}),
	buyer: z.strictObject({
		registeredName: z.string().min(1),
		tin: nullableText,
		address: nullableText,
	}),
	lines: z
		.array(
			z.strictObject({
				lineNumber: z.int().positive(),
				description: z.string().min(1),
				unit: nullableText,
				quantity: z.string().regex(/^\d+\.\d{4}$/),
				unitPrice: money,
				amount: money,
				discountAmount: optionalMoney,
				vatAmount: optionalMoney,
				localSalesVatAmount: money.optional(),
				taxType: taxType.nullable(),
				vatInclusive: z.boolean().nullable(),
			})
		)
		.min(1),
	totals: z.strictObject({
		grossAmount: money,
		discountAmount: money,
		vatableSales: money,
		vatExemptSales: optionalMoney,
		zeroRatedSales: optionalMoney,
		nonVatSales: optionalMoney,
		exemptSales: optionalMoney,
		outputVat: money,
		withholdingTax: optionalMoney,
		statutoryDiscountAmount: optionalMoney,
		netAmount: money,
		totalAmountDue: optionalMoney,
	}),
})

export const invoiceSalesDataSchema = z.toJSONSchema(salesData, { target: "draft-07" })

const optionalCapturedText = z.string().nullish()
const capturedAmount = z.number().finite()
const optionalCapturedAmount = capturedAmount.nullish()
const salesDataSource = z.object({
	version: z.literal(1),
	payment: z.never().optional(),
	receipt: z.object({
		companyId: z.string(),
		documentNo: z.string(),
		documentLabel: optionalCapturedText,
		documentStatus: optionalCapturedText,
		isDraft: z.literal(false).optional(),
		isElectronicInvoice: z.literal(true).optional(),
		paymentDetails: z.never().optional(),
		transactionDate: z.string(),
		dueDate: optionalCapturedText,
		salesType: z.enum(["cash", "credit"]),
		taxTreatment: z.union([taxType, z.literal("mixed"), z.literal("")]).nullish(),
		vatOnLocalSales: VatOnLocalSalesSummarySchema.optional(),
		sellerRegisteredName: z.string(),
		sellerTradeName: optionalCapturedText,
		sellerTin: z.string(),
		sellerAddress: z.string(),
		sellerBranchCode: optionalCapturedText,
		sellerVatRegistrationType: z.enum(["vat", "non_vat", "unconfigured", ""]).nullish(),
		eInvoicePermitNo: optionalCapturedText,
		ptuNo: optionalCapturedText,
		customerName: z.string(),
		customerTin: optionalCapturedText,
		customerAddress: optionalCapturedText,
		lineItems: z
			.array(
				z.object({
					description: z.string(),
					unit: optionalCapturedText,
					quantity: capturedAmount.positive(),
					unitPrice: capturedAmount,
					amount: capturedAmount,
					discountAmount: optionalCapturedAmount,
					vatAmount: optionalCapturedAmount,
					localSalesVatAmount: money.optional(),
					taxType: z.union([taxType, z.literal("")]).nullish(),
					vatInclusive: z.boolean().nullish(),
				})
			)
			.min(1),
		grossAmount: capturedAmount,
		discountAmount: capturedAmount,
		vatableSales: capturedAmount,
		vatExemptSales: optionalCapturedAmount,
		vatZeroRatedSales: optionalCapturedAmount,
		nonVatSales: optionalCapturedAmount,
		exemptSales: optionalCapturedAmount,
		outputVat: capturedAmount,
		withholdingTax: optionalCapturedAmount,
		statutoryDiscountAmount: optionalCapturedAmount,
		scPwdDiscount: optionalCapturedAmount,
		netAmount: capturedAmount,
		totalAmountDue: optionalCapturedAmount,
	}),
})

export class InvoiceSalesDataError extends Error {
	constructor(
		readonly code: string,
		message: string
	) {
		super(message)
	}
}

function decimal(value: number, scale: 2 | 4) {
	// Above these bounds a legacy numeric snapshot may have lost a cent or a quantity digit.
	const limit = scale === 2 ? 10 ** 13 : 10 ** 10
	const fixed = value.toFixed(scale)
	const tolerance = Math.max(1, value) * Number.EPSILON * 4
	if (value < 0 || value >= limit || Math.abs(value - Number(fixed)) > tolerance) {
		throw new InvoiceSalesDataError(
			"INVOICE_SALES_DATA_PRECISION",
			"The saved invoice contains an amount or quantity that needs a precision review."
		)
	}
	return fixed
}

function optionalDecimal(value: number | null | undefined) {
	return value === null || value === undefined ? null : decimal(value, 2)
}

function nullable(value: string | null | undefined) {
	return value?.trim() || null
}

function civilDate(value: string) {
	const timestamp = z.iso.datetime({ offset: true }).safeParse(value)
	if (!timestamp.success) return value
	const instant = new Date(value)
	return Number.isFinite(instant.getTime()) ? philippineDateOnly(instant) : value
}

function cents(value: string) {
	return parseInvoiceMoneyCents(value)!
}

function assertTotals(data: z.infer<typeof salesData>) {
	const { totals, lines } = data
	const net = lines.reduce((sum, line) => sum + cents(line.amount), 0n)
	const vat = lines.reduce((sum, line) => sum + cents(line.vatAmount ?? "0.00"), 0n)
	const due = cents(totals.netAmount) - cents(totals.withholdingTax ?? "0.00")
	const localVat = data.invoice.vatOnLocalSales
	const lineLocalVat = lines.reduce(
		(sum, line) => sum + cents(line.localSalesVatAmount ?? "0.00"),
		0n
	)
	const recordedLocalVat = localVat ? cents(localVat.vatAmount) : 0n
	const outsideSellerAmount = localVat?.remittance !== "seller_b2c" ? recordedLocalVat : 0n
	if (
		net !== cents(totals.netAmount) ||
		(lines.every(line => line.vatAmount !== null) && vat !== cents(totals.outputVat)) ||
		lineLocalVat !== recordedLocalVat ||
		(localVat &&
			(cents(localVat.taxableSales) !== cents(totals.vatableSales) ||
				cents(localVat.grossTransactionValue) !== net + outsideSellerAmount ||
				cents(localVat.amountDueToSeller) !== due)) ||
		(totals.withholdingTax !== null &&
			totals.totalAmountDue !== null &&
			(due > 0n ? due : 0n) !== cents(totals.totalAmountDue))
	) {
		throw new InvoiceSalesDataError(
			"INVOICE_SALES_DATA_TOTALS",
			"The saved line totals, VAT, or amount due do not reconcile. Review the issued invoice."
		)
	}
}

export function buildInvoiceSalesData(
	snapshot: unknown,
	scope: { companyId: string; documentNumber: string; documentId: string }
) {
	const source = salesDataSource.safeParse(snapshot)
	const receipt = source.success ? source.data.receipt : null
	if (
		!receipt ||
		receipt.companyId !== scope.companyId ||
		receipt.documentNo !== scope.documentNumber ||
		!scope.documentNumber.trim() ||
		receipt.documentStatus === "draft"
	) {
		throw new InvoiceSalesDataError(
			"INVOICE_SALES_DATA_SOURCE",
			"The saved issued invoice needs review before sales-data export."
		)
	}
	const dueDate = nullable(receipt.dueDate)
	const parsed = salesData.safeParse({
		format: "quanby-invoice-sales-data",
		version: 1,
		birSubmission: false,
		source: { archiveDocumentId: scope.documentId, snapshotSha256: invoiceSnapshotHash(snapshot) },
		invoice: {
			number: receipt.documentNo,
			kind: nullable(receipt.documentLabel),
			date: civilDate(receipt.transactionDate),
			dueDate: dueDate === null ? null : civilDate(dueDate),
			salesType: receipt.salesType,
			taxTreatment: receipt.taxTreatment || null,
			...(receipt.vatOnLocalSales && { vatOnLocalSales: receipt.vatOnLocalSales }),
			currency: "PHP",
		},
		seller: {
			registeredName: receipt.sellerRegisteredName.trim(),
			tradeName: nullable(receipt.sellerTradeName),
			tin: receipt.sellerTin.trim(),
			address: receipt.sellerAddress.trim(),
			branchCode: nullable(receipt.sellerBranchCode),
			vatRegistrationType: receipt.sellerVatRegistrationType || null,
			electronicInvoicePermitNumber: nullable(receipt.eInvoicePermitNo),
			permitToUseNumber: nullable(receipt.ptuNo),
		},
		buyer: {
			// The data file needs a name; the printed invoice leaves it blank.
			registeredName: receipt.customerName.trim() || "Walk-in Customer",
			tin: nullable(receipt.customerTin),
			address: nullable(receipt.customerAddress),
		},
		lines: receipt.lineItems.map((line, index) => ({
			lineNumber: index + 1,
			description: line.description.trim(),
			unit: nullable(line.unit),
			quantity: decimal(line.quantity, 4),
			unitPrice: decimal(line.unitPrice, 2),
			amount: decimal(line.amount, 2),
			discountAmount: optionalDecimal(line.discountAmount),
			vatAmount: optionalDecimal(line.vatAmount),
			...(line.localSalesVatAmount !== undefined && {
				localSalesVatAmount: line.localSalesVatAmount,
			}),
			taxType: line.taxType || null,
			vatInclusive: line.vatInclusive ?? null,
		})),
		totals: {
			grossAmount: decimal(receipt.grossAmount, 2),
			discountAmount: decimal(receipt.discountAmount, 2),
			vatableSales: decimal(receipt.vatableSales, 2),
			vatExemptSales: optionalDecimal(receipt.vatExemptSales),
			zeroRatedSales: optionalDecimal(receipt.vatZeroRatedSales),
			nonVatSales: optionalDecimal(receipt.nonVatSales),
			exemptSales: optionalDecimal(receipt.exemptSales),
			outputVat: decimal(receipt.outputVat, 2),
			withholdingTax: optionalDecimal(receipt.withholdingTax),
			statutoryDiscountAmount: optionalDecimal(
				receipt.statutoryDiscountAmount ?? receipt.scPwdDiscount
			),
			netAmount: decimal(receipt.netAmount, 2),
			totalAmountDue: optionalDecimal(receipt.totalAmountDue),
		},
	})
	if (!parsed.success) {
		throw new InvoiceSalesDataError(
			"INVOICE_SALES_DATA_FIELDS",
			"The saved seller, buyer, invoice date, or line details need review before export."
		)
	}
	assertTotals(parsed.data)
	return Buffer.from(`${JSON.stringify(parsed.data, null, 2)}\n`, "utf8")
}
