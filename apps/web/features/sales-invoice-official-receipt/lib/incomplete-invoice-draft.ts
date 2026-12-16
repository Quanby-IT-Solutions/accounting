import { parseInvoiceMoneyCents } from "@repo/contracts/invoice-calculation"

import type { SalesInvoice } from "../api/use-sales-invoice-official-receipt"

const ZERO_TAX_TREATMENTS = new Set(["vat_exempt", "zero_rated", "non_vat", "out_of_scope"])

function isInvoiceDate(value: string | null) {
	if (!value || !/^(?!0000)\d{4}-\d{2}-\d{2}$/.test(value)) return false
	const date = new Date(`${value}T00:00:00Z`)
	return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value
}

function mayRestoreLegacyExemptTax(invoice: SalesInvoice) {
	const net = parseInvoiceMoneyCents(invoice.netAmount)
	return (
		(invoice.sellerVatRegistrationType === "vat" ||
			invoice.sellerVatRegistrationType === "non_vat") &&
		net !== null &&
		net > 0n &&
		parseInvoiceMoneyCents(invoice.vatExemptAmount) === net &&
		parseInvoiceMoneyCents(invoice.vatableAmount) === 0n &&
		parseInvoiceMoneyCents(invoice.zeroRatedAmount) === 0n &&
		parseInvoiceMoneyCents(invoice.outputVatAmount) === 0n
	)
}

export function incompleteDraftFields(invoice: SalesInvoice & { pendingSync?: boolean }): string[] {
	if (
		invoice.status !== "draft" ||
		invoice.id <= 0 ||
		invoice.recordOrigin === "historical" ||
		invoice.postingStatus === "posted" ||
		invoice.postedAt ||
		invoice.canonicalJournalEntryId ||
		invoice.manualSerial?.trim() ||
		invoice.offlineProvisionalNumber?.trim() ||
		invoice.finalNumber?.trim() ||
		invoice.pendingSync
	)
		return []

	const fields: string[] = []
	if (!invoice.companyId.trim()) fields.push("Seller")
	if (!invoice.branchId) fields.push("Issuing branch")
	// Only a charge sale needs a customer.
	if (!invoice.customerId && invoice.salesType !== "cash") fields.push("Customer")
	if (!isInvoiceDate(invoice.transactionDate)) fields.push("Invoice date")

	const lines = invoice.lineItems
	if (!lines.length) return [...fields, "Line items"]
	if (lines.some(line => !line.productServiceId && !line.description.trim()))
		fields.push("Item description")
	if (
		lines.some(
			line => !/^\d{1,10}(?:\.\d{1,4})?$/.test(line.quantity.trim()) || Number(line.quantity) <= 0
		)
	)
		fields.push("Positive quantity")
	if (lines.some(line => parseInvoiceMoneyCents(line.unitPrice) === null)) fields.push("Unit price")

	const usesRecordedBenefit = Boolean(
		invoice.statutoryBenefitVerification ||
		invoice.oscaPwdIdNo?.trim() ||
		invoice.statutoryDiscountBreakdown?.length ||
		Number(invoice.scPwdDiscount) > 0
	)
	const mayRestoreLegacyTax = mayRestoreLegacyExemptTax(invoice)
	if (
		!usesRecordedBenefit &&
		lines.some(
			line =>
				!line.taxConfigId &&
				!line.productServiceId &&
				!(
					parseInvoiceMoneyCents(line.vatAmount) === 0n &&
					(line.taxType ? ZERO_TAX_TREATMENTS.has(line.taxType) : mayRestoreLegacyTax)
				)
		)
	)
		fields.push("Tax treatment")

	return fields
}
