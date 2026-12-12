import { z } from "zod"

import { invoiceMoney, parseInvoiceMoneyCents } from "@repo/contracts/invoice-calculation"

import type { ArchivedInvoiceEisLine, ArchivedInvoiceEisSource } from "./archive-types"
import {
	BIR_CAS_MAX_SOURCE_LINE_ITEMS,
	casSourceTaxType,
	casTransactionClass,
} from "./bir-cas-sales-data.schema"

const savedText = z.string().trim().nullish()
const requiredText = z.string().trim().min(1)
// The archive stored numeric values. Above this bound the original cents are ambiguous.
const savedNumber = z
	.number()
	.min(0)
	.lt(10 ** 13)
const invoiceTypes = {
	"Sales Invoice": "sales_invoice",
	"Service Invoice": "service_invoice",
	"Commercial Invoice": "commercial_invoice",
} as const
const tinPattern = /^(\d{3})-?(\d{3})-?(\d{3})(?:-?(\d{3}|\d{5}))?$/

const legacyInvoice = z.object({
	version: z.literal(1),
	payment: z.never().optional(),
	qrRendition: z.never().optional(),
	receipt: z.object({
		companyId: requiredText,
		documentNo: requiredText,
		documentLabel: z.enum(["Sales Invoice", "Service Invoice", "Commercial Invoice"]),
		documentStatus: z.enum(["posted", "paid", "partially_paid", "refunded"]).optional(),
		isDraft: z.literal(false).optional(),
		isElectronicInvoice: z.literal(true).optional(),
		paymentDetails: z.never().optional(),
		transactionDate: requiredText,
		sellerRegisteredName: requiredText,
		sellerTradeName: savedText,
		sellerTin: requiredText,
		sellerBranchCode: savedText,
		sellerAddress: requiredText,
		sellerVatRegistrationType: z.enum(["vat", "non_vat"]),
		ptuNo: savedText,
		eInvoicePermitNo: savedText,
		customerName: requiredText,
		customerTin: savedText,
		customerAddress: savedText,
		statutoryDiscountBreakdown: z.array(z.never()).max(0).nullish(),
		groupDiscountAllocation: z.null().optional(),
		scPwdDiscount: z.literal(0).nullish(),
		statutoryDiscountAmount: z.literal(0).nullish(),
		netAmount: savedNumber,
		outputVat: savedNumber,
		vatableSales: savedNumber,
		vatZeroRatedSales: savedNumber,
		vatExemptSales: savedNumber,
		nonVatSales: savedNumber.optional(),
		exemptSales: savedNumber.optional(),
		withholdingTax: savedNumber,
		lineItems: z
			.array(
				z.object({
					description: requiredText,
					unit: savedText,
					quantity: savedNumber.positive(),
					unitPrice: savedNumber,
					amount: savedNumber,
					discountAmount: savedNumber,
					vatAmount: savedNumber,
					vatInclusive: z.boolean(),
					taxType: casSourceTaxType,
				})
			)
			.min(1)
			.max(BIR_CAS_MAX_SOURCE_LINE_ITEMS),
	}),
})

type LegacyReceipt = z.infer<typeof legacyInvoice>["receipt"]

function savedBranchCode(receipt: LegacyReceipt) {
	const tin = tinPattern.exec(receipt.sellerTin)
	if (!tin || `${tin[1]}${tin[2]}${tin[3]}` === "000000000") return null
	const suffix = tin[4]?.padStart(5, "0")
	const branch = receipt.sellerBranchCode || suffix
	if (!branch || !/^\d{3}(?:\d{2})?$/.test(branch)) return null
	const normalized = branch.padStart(5, "0")
	return suffix && suffix !== normalized ? null : normalized
}

/** Reconstruct only facts proved by the original snapshot's ordinary line and header amounts. */
export function recoverLegacyBirCasSource(
	snapshot: unknown,
	scope: { companyId: string; invoiceId: number; documentNumber: string }
): ArchivedInvoiceEisSource | null {
	const parsed = legacyInvoice.safeParse(snapshot)
	if (!parsed.success || !Number.isSafeInteger(scope.invoiceId) || scope.invoiceId <= 0) return null
	const receipt = parsed.data.receipt
	if (receipt.companyId !== scope.companyId || receipt.documentNo !== scope.documentNumber)
		return null
	const branchCode = savedBranchCode(receipt)
	if (!branchCode) return null

	const lines: ArchivedInvoiceEisLine[] = []
	const buckets = { vatable: 0n, zero_rated: 0n, vat_exempt: 0n, non_vat: 0n }
	let netAmount = 0n
	let outputVat = 0n
	for (const [index, line] of receipt.lineItems.entries()) {
		const quantity = parseInvoiceMoneyCents(line.quantity)
		const unitPrice = parseInvoiceMoneyCents(line.unitPrice)
		const savedAmount = parseInvoiceMoneyCents(line.amount)
		const discount = parseInvoiceMoneyCents(line.discountAmount)
		const vat = parseInvoiceMoneyCents(line.vatAmount)
		if (
			quantity === null ||
			unitPrice === null ||
			savedAmount === null ||
			discount === null ||
			vat === null
		)
			return null
		if ((quantity * unitPrice + 50n) / 100n !== savedAmount + discount) return null
		if (line.taxType !== "vatable" && vat > 0n) return null
		if (!casTransactionClass(receipt.sellerVatRegistrationType, line.taxType)) return null
		// The original pre-discount net-of-VAT base cannot be determined from the face discount.
		if (line.vatInclusive && line.taxType === "vatable" && discount > 0n) return null
		const revenue = savedAmount - (line.vatInclusive ? vat : 0n)
		if (revenue < 0n) return null
		buckets[line.taxType] += revenue
		outputVat += vat
		netAmount += revenue + vat
		lines.push({
			lineNo: index + 1,
			description: line.description,
			unit: line.unit ?? "",
			quantity: invoiceMoney(quantity),
			taxType: line.taxType,
			revenueAmount: invoiceMoney(revenue),
			outputVatAmount: invoiceMoney(vat),
			eisNetBase: invoiceMoney(revenue + discount),
			eisNetDiscount: invoiceMoney(discount),
			eisDiscountCategory: "regular",
			eisTaxSales: invoiceMoney(revenue),
		})
	}
	const withholdingTax = parseInvoiceMoneyCents(receipt.withholdingTax)
	const vatExemptAmount = buckets.vat_exempt + buckets.non_vat
	if (
		withholdingTax === null ||
		withholdingTax > netAmount ||
		netAmount !== parseInvoiceMoneyCents(receipt.netAmount) ||
		outputVat !== parseInvoiceMoneyCents(receipt.outputVat) ||
		buckets.vatable !== parseInvoiceMoneyCents(receipt.vatableSales) ||
		buckets.zero_rated !== parseInvoiceMoneyCents(receipt.vatZeroRatedSales) ||
		vatExemptAmount !== parseInvoiceMoneyCents(receipt.vatExemptSales) ||
		(receipt.nonVatSales !== undefined &&
			buckets.non_vat !== parseInvoiceMoneyCents(receipt.nonVatSales)) ||
		(receipt.exemptSales !== undefined &&
			buckets.vat_exempt !== parseInvoiceMoneyCents(receipt.exemptSales))
	)
		return null
	return {
		version: 1,
		profile: "issued-invoice-sales-reporting-v1",
		invoice: {
			id: scope.invoiceId,
			companyId: receipt.companyId,
			documentNo: receipt.documentNo,
			documentType: invoiceTypes[receipt.documentLabel],
			transactionDate: receipt.transactionDate,
			sellerVatRegistrationType: receipt.sellerVatRegistrationType,
			netAmount: invoiceMoney(netAmount),
			outputVatAmount: invoiceMoney(outputVat),
			vatableAmount: invoiceMoney(buckets.vatable),
			zeroRatedAmount: invoiceMoney(buckets.zero_rated),
			vatExemptAmount: invoiceMoney(vatExemptAmount),
			withholdingTax: invoiceMoney(withholdingTax),
		},
		seller: {
			tin: receipt.sellerTin,
			branchCode,
			registeredName: receipt.sellerRegisteredName,
			businessName: receipt.sellerTradeName ?? "",
			email: "",
			address: receipt.sellerAddress,
			ptuNo: receipt.ptuNo ?? "",
			eInvoicePermitNo: receipt.eInvoicePermitNo ?? "",
		},
		buyer: {
			name: receipt.customerName,
			businessName: "",
			tin: receipt.customerTin ?? "",
			email: "",
			address: receipt.customerAddress ?? "",
		},
		lines,
	}
}
