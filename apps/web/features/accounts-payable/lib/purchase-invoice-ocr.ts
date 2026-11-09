import {
	INVOICE_OCR_FIELD_ALIASES,
	invoiceOcrAmountMismatch,
	invoiceOcrField,
	invoiceOcrLineReviewMessages,
	invoiceOcrLines,
	invoiceOcrTotals,
	normalizeInvoiceOcrDate,
	parseInvoiceOcrNumber,
	type InvoiceOcrInput,
} from "../../source-document-ocr/lib/invoice-ocr-mapping"

export function normalizePurchaseInvoiceOcr(input: InvoiceOcrInput) {
	const rawDate = invoiceOcrField(input, ...INVOICE_OCR_FIELD_ALIASES.document_date)
	const sourceAmounts = invoiceOcrTotals(input)
	const lines = invoiceOcrLines(input)
	const subtotal = lines.reduce(
		(sum, line) => sum + Number(line.quantity) * Number(line.unitPrice),
		0
	)
	const canApplyInvoiceVat =
		lines.length > 0 &&
		Number.isFinite(subtotal) &&
		lines.every(line => line.quantity !== "" && line.unitPrice !== "") &&
		sourceAmounts.vat !== "" &&
		sourceAmounts.total !== "" &&
		!invoiceOcrAmountMismatch(subtotal + Number(sourceAmounts.vat), sourceAmounts.total)
	const rawVatableSales = invoiceOcrField(input, "vatable_sales")
	const vatableSales = parseInvoiceOcrNumber(rawVatableSales)
	const hasMixedOrUnreadableTaxBases = ["vat_exempt_sales", "vat_zero_rated_sales"].some(key => {
		const rawAmount = invoiceOcrField(input, key)
		if (!rawAmount) return false
		const amount = parseInvoiceOcrNumber(rawAmount)
		return amount === null || amount !== 0
	})
	const canAllocateInvoiceVat =
		canApplyInvoiceVat &&
		subtotal > 0 &&
		Number.isSafeInteger(Math.round(subtotal * 100)) &&
		Number.isSafeInteger(Math.round(Number(sourceAmounts.vat) * 100)) &&
		vatableSales !== null &&
		vatableSales > 0 &&
		!invoiceOcrAmountMismatch(subtotal, String(vatableSales)) &&
		!hasMixedOrUnreadableTaxBases &&
		lines.every(line => line.taxAmount === undefined)
	const allocatedVat = canAllocateInvoiceVat
		? allocateVatCents(
				lines.map(line => Number(line.quantity) * Number(line.unitPrice)),
				Number(sourceAmounts.vat)
			)
		: null
	return {
		sourceAmounts,
		lineReviewMessages: invoiceOcrLineReviewMessages(input, true),
		invoiceNo: invoiceOcrField(input, ...INVOICE_OCR_FIELD_ALIASES.invoice_number),
		invoiceDate: normalizeInvoiceOcrDate(rawDate),
		dateNeedsReview: Boolean(rawDate && !normalizeInvoiceOcrDate(rawDate)),
		supplierName: invoiceOcrField(input, ...INVOICE_OCR_FIELD_ALIASES.vendor_name),
		supplierTin: invoiceOcrField(input, ...INVOICE_OCR_FIELD_ALIASES.vendor_tin),
		supplierAddress: invoiceOcrField(input, ...INVOICE_OCR_FIELD_ALIASES.vendor_address),
		lines: lines.map((line, index) => ({
			id: `ocr-line-${index + 1}`,
			description: line.description,
			quantity: line.quantity,
			unitCost: line.unitPrice,
			taxAmount:
				line.taxAmount ??
				allocatedVat?.[index] ??
				(lines.length === 1 &&
				canApplyInvoiceVat &&
				!rawVatableSales &&
				!hasMixedOrUnreadableTaxBases
					? sourceAmounts.vat
					: ""),
		})),
	}
}

function allocateVatCents(bases: number[], vat: number) {
	const subtotal = bases.reduce((sum, base) => sum + base, 0)
	const vatCents = Math.round(vat * 100)
	const shares = bases.map((base, index) => {
		const exactCents = (base / subtotal) * vatCents
		const cents = Math.floor(exactCents)
		return { index, cents, remainder: exactCents - cents }
	})
	const remainingCents = vatCents - shares.reduce((sum, share) => sum + share.cents, 0)
	const ranked = [...shares].sort((a, b) => b.remainder - a.remainder || a.index - b.index)
	for (let index = 0; index < remainingCents; index++) ranked[index]!.cents++
	return shares.map(share => (share.cents / 100).toFixed(2))
}
