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

export function invoiceOcrSummaryAmounts(input: InvoiceOcrInput) {
	const amount = (...keys: string[]) => {
		const parsed = parseInvoiceOcrNumber(invoiceOcrField(input, ...keys))
		return parsed === null || parsed < 0 ? "" : parsed.toFixed(2)
	}
	return {
		...invoiceOcrTotals(input),
		// Gross sales cannot stand in for the final amount after discounts and withholding.
		total: amount("total_amount_due", "total_amount"),
		totalSales: amount("total_sales_vat_inclusive"),
		lessVat: amount("less_vat"),
		netOfVat: amount("amount_net_of_vat"),
		discount: amount("discount_amount") || amount("sc_pwd_discount"),
		additionalVat: amount("additional_vat"),
		withholding: amount("withholding_tax"),
		vatableSales: amount("vatable_sales"),
		vatExemptSales: amount("vat_exempt_sales"),
		vatZeroRatedSales: amount("vat_zero_rated_sales"),
	}
}

export function invoiceOcrSummaryDifferences(
	computed: {
		isComplete: boolean
		totalAmountDue: string
		vatAmount: string
		totalSalesVatInclusive: string
		lessVat: string
		amountNetOfVat: string
		discountBase: string
		additionalVat: string
		withholdingTax: string
		vatableSales?: string
		vatExemptSales?: string
		vatZeroRatedSales?: string
	},
	source: ReturnType<typeof invoiceOcrSummaryAmounts>
) {
	if (!computed.isComplete) return []
	const comparisons = [
		["Total amount due", source.total, computed.totalAmountDue],
		["VAT amount", source.vat, computed.vatAmount],
		["Total sales", source.totalSales, computed.totalSalesVatInclusive],
		["Less: VAT", source.lessVat, computed.lessVat],
		["Net of VAT", source.netOfVat, computed.amountNetOfVat],
		["Discount", source.discount, computed.discountBase],
		["Add: VAT", source.additionalVat, computed.additionalVat],
		["Withholding tax", source.withholding, computed.withholdingTax],
		["VATable sales", source.vatableSales, computed.vatableSales ?? ""],
		["VAT-exempt sales", source.vatExemptSales, computed.vatExemptSales ?? ""],
		["Zero-rated sales", source.vatZeroRatedSales, computed.vatZeroRatedSales ?? ""],
	] as const
	return comparisons
		.filter(
			([, original, calculated]) =>
				original !== "" &&
				calculated !== "" &&
				Math.round(Number(calculated) * 100) !== Math.round(Number(original) * 100)
		)
		.map(([label, original, calculated]) => ({
			label,
			source: original,
			calculated,
			difference: (Number(calculated) - Number(original)).toFixed(2),
		}))
}

export function invoiceOcrHasUnreadableAmounts(input: InvoiceOcrInput) {
	return [
		invoiceOcrField(input, ...INVOICE_OCR_FIELD_ALIASES.total_amount_due),
		invoiceOcrField(input, ...INVOICE_OCR_FIELD_ALIASES.vat_amount),
		...[
			"total_sales_vat_inclusive",
			"less_vat",
			"amount_net_of_vat",
			"sc_pwd_discount",
			"discount_amount",
			"additional_vat",
			"withholding_tax",
			"vatable_sales",
			"vat_exempt_sales",
			"vat_zero_rated_sales",
		].map(key => invoiceOcrField(input, key)),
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
		.trim()
	// OCR may merge adjacent numeric cells. Only validated thousands groups
	// permit internal spaces; "177 1113" must not become a price of 1771113.
	if (/\s/.test(text)) {
		if (!/^-?\d{1,3}(?:\s+\d{3})+(?:[.,]\d{1,2})?$/.test(text)) return null
		text = text.replace(/\s+/g, "")
	}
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
		sourceAmount?: string
		discountAmount?: string
		reviewReasons?: string[]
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
		const discountAmountColumn = column(table.headers, [
			"discount amount",
			"less discount",
			"discount",
		])
		const discountRateColumn = column(table.headers, [
			"discount rate",
			"discount percent",
			"disc percent",
		])
		const amountDiscountColumn =
			discountAmountColumn >= 0 &&
			!/%|\brate\b|\bpercent\b/i.test(table.headers[discountAmountColumn] ?? "")
				? discountAmountColumn
				: -1
		const percentDiscountColumn =
			discountRateColumn >= 0
				? discountRateColumn
				: table.headers.findIndex(value =>
						/^(?:disc(?:ount)?)[\s.%]*(?:%|percent|rate)/i.test(value.trim())
					)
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
			const quantityAndUnit = /^(\d+(?:[.,]\d+)?)\s*([a-z][a-z .\/-]*)$/i.exec(rawQuantity)
			const quantity = parseInvoiceOcrNumber(quantityAndUnit?.[1] ?? rawQuantity)
			const amount = amountColumn >= 0 ? parseInvoiceOcrNumber(row[amountColumn]) : null
			const rawPrice = priceColumn >= 0 ? (row[priceColumn]?.trim() ?? "") : ""
			const price = parseInvoiceOcrNumber(rawPrice)
			const tax = taxColumn >= 0 ? parseInvoiceOcrNumber(row[taxColumn]) : null
			const rawDiscount = amountDiscountColumn >= 0 ? (row[amountDiscountColumn]?.trim() ?? "") : ""
			const percentageInDiscountCell = /%$/.test(rawDiscount)
			const rawDiscountRate =
				(percentDiscountColumn >= 0 ? (row[percentDiscountColumn]?.trim() ?? "") : "") ||
				(percentageInDiscountCell ? rawDiscount : "")
			const discount = parseInvoiceOcrNumber(percentageInDiscountCell ? "" : rawDiscount)
			const discountRate = parseInvoiceOcrNumber(rawDiscountRate.replace(/\s*%$/, ""))
			const hasDiscount = amountDiscountColumn >= 0 || percentDiscountColumn >= 0
			const calculatedDiscount =
				discount !== null && discount >= 0
					? discount
					: discountRate !== null &&
						  discountRate >= 0 &&
						  discountRate <= 100 &&
						  quantity !== null &&
						  quantity > 0 &&
						  price !== null &&
						  price >= 0
						? Math.round(quantity * price * discountRate) / 100
						: null
			const unitPrice =
				price ??
				(!rawPrice && !hasDiscount && amount !== null && quantity !== null && quantity > 0
					? amount / quantity
					: null)
			const reviewReasons: string[] = []
			if (rawDiscount && !percentageInDiscountCell && (discount === null || discount < 0))
				reviewReasons.push("Review the unreadable line discount amount against the invoice.")
			if (rawDiscountRate && (discountRate === null || discountRate < 0 || discountRate > 100))
				reviewReasons.push("Review the unreadable line discount rate against the invoice.")
			if (
				rawDiscountRate &&
				discountRate !== null &&
				discountRate >= 0 &&
				discountRate <= 100 &&
				calculatedDiscount === null
			)
				reviewReasons.push(
					"Review the quantity and unit price before calculating the line discount."
				)
			if (
				discount !== null &&
				discountRate !== null &&
				quantity !== null &&
				price !== null &&
				Math.abs(discount - Math.round(quantity * price * discountRate) / 100) > 0.01
			)
				reviewReasons.push("The line discount amount and rate do not reconcile.")
			if (
				calculatedDiscount !== null &&
				quantity !== null &&
				price !== null &&
				calculatedDiscount > quantity * price
			)
				reviewReasons.push("The line discount exceeds its quantity multiplied by unit price.")
			lines.push({
				description,
				quantity: quantity === null || quantity <= 0 ? "" : String(quantity),
				unit: (unitColumn >= 0 ? row[unitColumn]?.trim() : "") || quantityAndUnit?.[2] || "",
				unitPrice: unitPrice === null || unitPrice < 0 ? "" : unitPrice.toFixed(2),
				...(amount !== null && amount >= 0 ? { sourceAmount: amount.toFixed(2) } : {}),
				...(tax !== null && tax >= 0 ? { taxAmount: tax.toFixed(2) } : {}),
				...(calculatedDiscount !== null ? { discountAmount: calculatedDiscount.toFixed(2) } : {}),
				...(reviewReasons.length ? { reviewReasons } : {}),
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

export function invoiceOcrLineReviewMessages(input: InvoiceOcrInput, purchase = false) {
	const lines = invoiceOcrLines(input)
	return [
		...new Set([
			...lines.flatMap(line => line.reviewReasons ?? []),
			...(purchase && lines.some(line => Number(line.discountAmount) > 0)
				? [
						"The purchase invoice includes line discounts. Review the source amounts before saving; the purchase form has no separate discount field.",
					]
				: []),
		]),
	]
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
