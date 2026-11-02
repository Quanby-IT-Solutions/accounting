export type InvoiceOcrInput = {
	fields: Record<string, { value: string | null; source?: string }>
	tables: Array<{ headers: string[]; rows: string[][] }>
}

export const INVOICE_OCR_FIELD_ALIASES = {
	invoice_number: [
		"invoice_number",
		"document_number",
		"sales_invoice_number",
		"service_invoice_number",
		"reference_number",
	],
	document_date: ["document_date", "invoice_date", "transaction_date"],
	due_date: ["due_date", "payment_due_date"],
	customer_name: ["customer_name", "buyer_name", "sold_to_name", "sold_to", "billed_to"],
	customer_tin: ["customer_tin", "buyer_tin", "sold_to_tin"],
	customer_address: ["customer_address", "buyer_address", "billing_address", "sold_to_address"],
	vendor_name: ["vendor_name", "supplier_name", "seller_name", "issued_by"],
	vendor_tin: ["vendor_tin", "supplier_tin", "seller_tin"],
	vendor_address: ["vendor_address", "supplier_address", "seller_address"],
	terms: ["terms", "payment_terms"],
	total_amount_due: ["total_amount_due", "total_amount", "total_sales_vat_inclusive"],
	vat_amount: ["vat_amount", "tax_amount"],
} as const

export function invoiceOcrFieldEntry<T extends { value: string | null; source?: string }>(
	input: { fields: Record<string, T> },
	...keys: string[]
): T | undefined {
	// A reviewed value, including an intentional blank, stops fallback to OCR aliases.
	// Otherwise clearing "customer_name" would restore the original "buyer_name".
	for (const key of keys) {
		const manual = Object.entries(input.fields).find(
			([name, field]) => header(name) === header(key) && field.source === "manual"
		)
		if (manual) return manual[1]
		const exact = input.fields[key]
		if (exact?.value?.trim()) return exact
		const normalizedKey = header(key)
		const candidates = Object.entries(input.fields)
			.filter(([name, field]) => header(name) === normalizedKey && field.value?.trim())
			.map(([, field]) => field)
		if (new Set(candidates.map(field => field.value!.trim())).size === 1) return candidates[0]
	}
	return undefined
}

export function invoiceOcrField(input: InvoiceOcrInput, ...keys: string[]) {
	return invoiceOcrFieldEntry(input, ...keys)?.value?.trim() ?? ""
}

export function invoiceOcrTotals(input: InvoiceOcrInput) {
	const amount = (...keys: string[]) => {
		const parsed = parseInvoiceOcrNumber(invoiceOcrField(input, ...keys))
		return parsed === null || parsed < 0 ? "" : parsed.toFixed(2)
	}
	return {
		total: amount(...INVOICE_OCR_FIELD_ALIASES.total_amount_due),
		vat: amount(...INVOICE_OCR_FIELD_ALIASES.vat_amount),
	}
}

export function invoiceOcrHasUnreadableAmounts(input: InvoiceOcrInput) {
	return [
		invoiceOcrField(input, ...INVOICE_OCR_FIELD_ALIASES.total_amount_due),
		invoiceOcrField(input, ...INVOICE_OCR_FIELD_ALIASES.vat_amount),
	].some(value => {
		if (!value) return false
		const parsed = parseInvoiceOcrNumber(value)
		return parsed === null || parsed < 0
	})
}

export function invoiceOcrAmountMismatch(computed: number, source: string) {
	const recognized = parseInvoiceOcrNumber(source)
	return (
		recognized !== null && Math.abs(Math.round(computed * 100) - Math.round(recognized * 100)) > 1
	)
}

export function parseInvoiceOcrNumber(value: string | null | undefined): number | null {
	let text = (value ?? "")
		.trim()
		.replace(/^(?:PHP|USD|₱|\$)\s*|\s*(?:PHP|USD|₱|\$)$/gi, "")
		.replace(/\s+/g, "")
	if (!text || !/^-?[\d.,]+$/.test(text)) return null
	if (text.includes(",") && text.includes(".")) {
		const decimal = text.lastIndexOf(",") > text.lastIndexOf(".") ? "," : "."
		const thousands = decimal === "," ? "." : ","
		const [whole, fraction, ...extra] = text.split(decimal)
		if (extra.length || !fraction || !/^\d+$/.test(fraction)) return null
		const groups = whole!.replace(/^-/, "").split(thousands)
		if (
			groups.length > 1 &&
			(!/^\d{1,3}$/.test(groups[0]!) || groups.slice(1).some(group => !/^\d{3}$/.test(group)))
		)
			return null
		text = `${whole!.split(thousands).join("")}.${fraction}`
	} else if (text.includes(",")) {
		if (/^-?\d{1,3}(,\d{3})+$/.test(text)) text = text.replaceAll(",", "")
		else if (/^-?\d+,\d{1,2}$/.test(text)) text = text.replace(",", ".")
		else return null
	}
	if (!/^-?\d+(?:\.\d+)?$/.test(text)) return null
	const number = Number(text)
	return Number.isFinite(number) ? number : null
}

export function normalizeInvoiceOcrDate(value: string) {
	const text = value.trim()
	let year: number, month: number, day: number
	const iso = /^(\d{4})[/.-](\d{1,2})[/.-](\d{1,2})(?:T.*)?$/.exec(text)
	const numeric = /^(\d{1,2})[/.\-](\d{1,2})[/.\-](\d{4})$/.exec(text)
	if (iso) {
		year = Number(iso[1])
		month = Number(iso[2])
		day = Number(iso[3])
	} else if (numeric) {
		const first = Number(numeric[1]),
			second = Number(numeric[2])
		if (first <= 12 && second <= 12 && first !== second) return ""
		year = Number(numeric[3])
		month = first > 12 ? second : first
		day = first > 12 ? first : second
	} else {
		const named =
			/^(?:([a-z]+)\.?[\s-]+(\d{1,2}),?|(\d{1,2})[\s-]+([a-z]+)\.?)[\s-]+(\d{4})$/i.exec(text)
		if (!named) return ""
		const monthName = (named[1] || named[4])!.toLowerCase()
		const months = [
			"january",
			"february",
			"march",
			"april",
			"may",
			"june",
			"july",
			"august",
			"september",
			"october",
			"november",
			"december",
		]
		month = months.findIndex(name => name === monthName || name.slice(0, 3) === monthName) + 1
		day = Number(named[2] || named[3])
		year = Number(named[5])
	}
	const check = new Date(Date.UTC(year, month - 1, day))
	if (
		check.getUTCFullYear() !== year ||
		check.getUTCMonth() !== month - 1 ||
		check.getUTCDate() !== day
	)
		return ""
	return `${year}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`
}

export function normalizeInvoiceOcrLabel(value: string) {
	return value
		.replace(/([a-z])([A-Z])/g, "$1 $2")
		.toLowerCase()
		.replace(/[^a-z0-9]+/g, " ")
		.trim()
}

const header = normalizeInvoiceOcrLabel

function column(headers: string[], aliases: string[]) {
	const normalized = headers.map(header)
	// Prefer a specific description/price alias over an earlier generic Item/Price column.
	for (const alias of aliases) {
		const exact = normalized.indexOf(alias)
		if (exact >= 0) return exact
		if (alias === "unit" || alias.length <= 3) continue
		const prefixed = normalized.findIndex(value => value.startsWith(`${alias} `))
		if (prefixed >= 0) return prefixed
	}
	return -1
}

export function invoiceOcrLines(input: InvoiceOcrInput) {
	const lines: Array<{
		description: string
		quantity: string
		unit: string
		unitPrice: string
		taxAmount?: string
	}> = []
	for (const table of input.tables) {
		const descriptionColumn = column(table.headers, [
			"description",
			"item description",
			"nature of service",
			"nature of services",
			"service description",
			"description of service",
			"description of services",
			"description nature of service",
			"description of goods",
			"goods services",
			"product service",
			"articles",
			"article",
			"particulars",
			"item",
			"product",
			"service",
		])
		if (descriptionColumn < 0) continue
		const quantityColumn = column(table.headers, [
			"quantity",
			"qty",
			"qty ordered",
			"qty unit",
			"quantity unit",
		])
		const unitColumn = column(table.headers, ["unit", "uom", "unit of measure"])
		const priceColumn = column(table.headers, ["unit price", "unit cost", "price", "rate", "cost"])
		const amountColumn = column(table.headers, [
			"amount",
			"line amount",
			"line total",
			"total amount",
			"total",
		])
		const taxColumn = column(table.headers, ["vat", "tax", "vat amount", "tax amount"])
		for (const row of table.rows) {
			const description = row[descriptionColumn]?.trim() ?? ""
			if (
				!description ||
				/^(?:sub\s*total|grand total|total(?: amount| sales| due| amount due)?|vat(?: amount|able sales| exempt sales| zero rated sales)?|tax(?: amount)?|amount due|less vat|amount net of vat|discount|withholding tax)$/.test(
					header(description)
				)
			)
				continue
			const rawQuantity = quantityColumn >= 0 ? (row[quantityColumn]?.trim() ?? "") : ""
			const quantityAndUnit = /^(\d+(?:[.,]\d+)?)\s+([a-z][a-z .\/-]*)$/i.exec(rawQuantity)
			const quantity = parseInvoiceOcrNumber(quantityAndUnit?.[1] ?? rawQuantity)
			const amount = amountColumn >= 0 ? parseInvoiceOcrNumber(row[amountColumn]) : null
			const price = priceColumn >= 0 ? parseInvoiceOcrNumber(row[priceColumn]) : null
			const tax = taxColumn >= 0 ? parseInvoiceOcrNumber(row[taxColumn]) : null
			const unitPrice =
				price ?? (amount !== null && quantity !== null && quantity > 0 ? amount / quantity : null)
			lines.push({
				description,
				quantity: quantity === null || quantity <= 0 ? "" : String(quantity),
				unit: (unitColumn >= 0 ? row[unitColumn]?.trim() : "") || quantityAndUnit?.[2] || "",
				unitPrice: unitPrice === null || unitPrice < 0 ? "" : unitPrice.toFixed(2),
				...(tax !== null && tax >= 0 ? { taxAmount: tax.toFixed(2) } : {}),
			})
		}
	}
	// Some service invoices contain one labeled service instead of a line-item table.
	// Use only explicit item fields; totals alone cannot establish quantity or price.
	if (!lines.length) {
		const description = invoiceOcrField(
			input,
			"item_description",
			"nature_of_service",
			"service_description",
			"description_of_goods",
			"description"
		)
		if (description) {
			const quantity = parseInvoiceOcrNumber(invoiceOcrField(input, "quantity", "qty"))
			const price = parseInvoiceOcrNumber(invoiceOcrField(input, "unit_price", "unit_cost", "rate"))
			lines.push({
				description,
				quantity: quantity !== null && quantity > 0 ? String(quantity) : "",
				unit: invoiceOcrField(input, "unit", "uom", "unit_of_measure"),
				unitPrice: price !== null && price >= 0 ? price.toFixed(2) : "",
			})
		}
	}
	return lines
}

export function matchInvoiceOcrParty<
	T extends { id: string | number; name: string; tin?: string | null },
>(records: T[], name: string, tin: string) {
	const normalizedTin = tin.replace(/\D/g, "")
	const normalizedName = name.trim().toLocaleLowerCase().replace(/\s+/g, " ")
	const matches = records.filter(record =>
		normalizedTin
			? record.tin?.replace(/\D/g, "") === normalizedTin
			: normalizedName !== "" &&
				record.name.trim().toLocaleLowerCase().replace(/\s+/g, " ") === normalizedName
	)
	return matches.length === 1 ? matches[0] : undefined
}
