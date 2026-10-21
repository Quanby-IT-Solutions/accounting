import {
	invoiceOcrAmountMismatch,
	invoiceOcrField,
	invoiceOcrLines,
	invoiceOcrTotals,
	normalizeInvoiceOcrDate,
	type InvoiceOcrInput,
} from "../../source-document-ocr/lib/invoice-ocr-mapping"

export function normalizePurchaseInvoiceOcr(input: InvoiceOcrInput) {
	const rawDate = invoiceOcrField(input, "document_date", "invoice_date")
	const sourceAmounts = invoiceOcrTotals(input)
	const lines = invoiceOcrLines(input)
	const subtotal = lines.reduce(
		(sum, line) => sum + Number(line.quantity) * Number(line.unitPrice),
		0
	)
	const canApplyInvoiceVat =
		sourceAmounts.vat !== "" &&
		sourceAmounts.total !== "" &&
		!invoiceOcrAmountMismatch(subtotal + Number(sourceAmounts.vat), sourceAmounts.total)
	return {
		sourceAmounts,
		invoiceNo: invoiceOcrField(input, "invoice_number", "document_number"),
		invoiceDate: normalizeInvoiceOcrDate(rawDate),
		dateNeedsReview: Boolean(rawDate && !normalizeInvoiceOcrDate(rawDate)),
		supplierName: invoiceOcrField(input, "vendor_name", "supplier_name"),
		supplierTin: invoiceOcrField(input, "vendor_tin", "supplier_tin"),
		supplierAddress: invoiceOcrField(input, "vendor_address", "supplier_address"),
		lines: lines.map((line, index) => ({
			id: `ocr-line-${index + 1}`,
			description: line.description,
			quantity: line.quantity,
			unitCost: line.unitPrice,
			taxAmount:
				line.taxAmount ?? (lines.length === 1 && canApplyInvoiceVat ? sourceAmounts.vat : ""),
		})),
	}
}
