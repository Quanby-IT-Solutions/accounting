import { BadRequestException } from "@nestjs/common"

import type { ReceiptTaxTreatment } from "@repo/contracts/receipt-template"

import { parsePhilippineBusinessDate } from "@/common/dates/philippine-business-date"

type HistoricalLine = {
	productServiceId?: number
	unit?: string
	description?: string
	quantity: string
	unitPrice: string
	discountAmount?: string
	vatInclusive?: boolean
	historicalTaxType?: Exclude<ReceiptTaxTreatment, "mixed">
	recordedVatAmount?: string
}
export type HistoricalInvoiceFacts = {
	sourceCustomerName?: string
	originalInvoiceNo?: string
	sourceReference?: string
	evidenceType?: "client_ledger_extract" | "original_invoice"
	historicalSellerVatRegistrationType?: "vat" | "non_vat"
	historicalFactsConfirmed?: boolean
	transactionDate: string
	lineItems: HistoricalLine[]
}
const money = (value: number) => Math.round((value + Number.EPSILON) * 100) / 100

function sourceDecimal(value: string, label: string, integerDigits: number, decimalPlaces: number) {
	const match = /^(\d+)(?:\.(\d+))?$/.exec(value)
	const integer = match?.[1]?.replace(/^0+(?=\d)/, "") ?? ""
	const fraction = match?.[2] ?? ""
	if (!match || integer.length > integerDigits || fraction.length > decimalPlaces)
		throw new BadRequestException(
			`Historical ${label} supports at most ${decimalPlaces} decimal places and ${integerDigits} integer digits. Preserve the source precision for review instead of rounding it.`
		)
	const parsed = Number(value)
	const stored = `${integer}.${fraction.padEnd(decimalPlaces, "0")}`
	if (!Number.isFinite(parsed) || parsed.toFixed(decimalPlaces) !== stored)
		throw new BadRequestException(`Historical ${label} precision cannot be preserved exactly.`)
	return parsed
}

export function historicalInvoiceFacts(input: HistoricalInvoiceFacts) {
	if (!input.sourceCustomerName?.trim())
		throw new BadRequestException(
			"The verified source customer name is required for historical capture."
		)
	if (!input.sourceReference?.trim() || !input.evidenceType)
		throw new BadRequestException(
			"Historical records require an evidence type and workbook/sheet/cell or original-document reference."
		)
	const transactionDate = parsePhilippineBusinessDate(
		input.transactionDate,
		"Original invoice date"
	)
	if (
		input.historicalFactsConfirmed &&
		(!input.originalInvoiceNo?.trim() ||
			input.evidenceType !== "original_invoice" ||
			!input.historicalSellerVatRegistrationType)
	)
		throw new BadRequestException(
			"Confirm historical facts only after reviewing the original invoice number, original invoice evidence, and seller registration."
		)
	return {
		transactionDate,
		originalInvoiceNo: input.originalInvoiceNo?.trim() || null,
		sourceReference: input.sourceReference.trim(),
		evidenceType: input.evidenceType,
		historicalFactsConfirmed: input.historicalFactsConfirmed === true,
	}
}

/** Recorded source amounts and treatments never consult today's registration or tax rates. */
export function computeHistoricalInvoiceTotals(input: HistoricalInvoiceFacts) {
	historicalInvoiceFacts(input)
	if (!input.lineItems.length)
		throw new BadRequestException("At least one source line is required.")
	const registration = input.historicalSellerVatRegistrationType ?? "unconfigured"
	const lines = input.lineItems.map((line, index) => {
		const quantity = sourceDecimal(line.quantity, "quantity", 10, 4),
			price = sourceDecimal(line.unitPrice, "unit price", 14, 2),
			discount = sourceDecimal(line.discountAmount ?? "0", "discount", 14, 2)
		if (line.productServiceId)
			throw new BadRequestException(
				"Historical records require source descriptions instead of current product defaults."
			)
		if (!line.description?.trim())
			throw new BadRequestException(
				"Each historical line requires the original source description."
			)
		if (
			!Number.isFinite(quantity) ||
			quantity <= 0 ||
			!Number.isFinite(price) ||
			price < 0 ||
			!Number.isFinite(discount) ||
			discount < 0 ||
			discount > money(quantity * price)
		)
			throw new BadRequestException(
				"Historical quantities, prices and discounts must be valid source amounts."
			)
		const gross = money(quantity * price),
			base = money(gross - discount),
			vat = sourceDecimal(line.recordedVatAmount ?? "0", "recorded VAT", 14, 2)
		if (!Number.isFinite(vat) || vat < 0 || (line.vatInclusive !== false && vat > base))
			throw new BadRequestException("Recorded VAT is invalid for the source line.")
		const taxType = line.historicalTaxType ?? null
		if (
			registration === "non_vat" &&
			(vat > 0 || taxType === "vatable" || taxType === "zero_rated")
		)
			throw new BadRequestException(
				"A historical NON-VAT invoice cannot contain VAT or VAT-registered treatments."
			)
		if (taxType && taxType !== "vatable" && vat > 0)
			throw new BadRequestException("Recorded VAT requires a VATable source treatment.")
		if (
			input.historicalFactsConfirmed &&
			(!taxType || (taxType === "vatable" && line.recordedVatAmount === undefined))
		)
			throw new BadRequestException(
				"Confirm the recorded treatment and VAT amount for every historical line."
			)
		return {
			lineNo: index + 1,
			productServiceId: null,
			unit: line.unit?.trim() || "unit",
			description: line.description.trim(),
			quantity: quantity.toFixed(4),
			unitPrice: price.toFixed(2),
			discountAmount: discount.toFixed(2),
			taxConfigId: null,
			taxType,
			vatInclusive: line.vatInclusive !== false,
			vatAmount: vat.toFixed(2),
			netAmount: base.toFixed(2),
			grossAmount: gross.toFixed(2),
			cogsAmount: "0.00",
			revenueAmount: money(line.vatInclusive === false ? base : base - vat).toFixed(2),
			outputVatAmount: vat.toFixed(2),
			inventoryReduction: "0.00",
			salesAccountId: null,
			inventoryAccountId: null,
			cogsAccountId: null,
			productType: null,
		}
	})
	const total = (get: (line: (typeof lines)[number]) => number) =>
		money(lines.reduce((sum, line) => sum + get(line), 0)).toFixed(2)
	return {
		sellerVatRegistrationType: registration as "vat" | "non_vat" | "unconfigured",
		grossAmount: total(line => Number(line.grossAmount)),
		discountAmount: total(line => Number(line.discountAmount)),
		vatableAmount: total(line => (line.taxType === "vatable" ? Number(line.revenueAmount) : 0)),
		vatExemptAmount: total(line =>
			["vat_exempt", "non_vat", "out_of_scope"].includes(line.taxType ?? "")
				? Number(line.netAmount)
				: 0
		),
		zeroRatedAmount: total(line => (line.taxType === "zero_rated" ? Number(line.netAmount) : 0)),
		outputVatAmount: total(line => Number(line.outputVatAmount)),
		netAmount: total(
			line => Number(line.netAmount) + (line.vatInclusive ? 0 : Number(line.outputVatAmount))
		),
		lines,
	}
}
