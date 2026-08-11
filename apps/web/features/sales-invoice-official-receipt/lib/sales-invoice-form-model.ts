export type SalesInvoiceEditorLine = {
	id: string
	productServiceId: string
	productServiceName: string
	unit: string
	description: string
	quantity: string
	unitPrice: string
	discountAmount: string
	taxConfigId: string
	vatInclusive: boolean
}

export type SalesInvoiceAdjustments = {
	scPwdDiscount: string
	withholdingTax: string
	additionalVat: string
}

export type InvoiceTaxOption = {
	id: string
	taxType: "vatable" | "vat_exempt" | "zero_rated" | "non_vat" | "out_of_scope"
	rate: string
}

type OcrValue = {
	value: string | null
}

export type SalesInvoiceOcrInput = {
	fields: Record<string, OcrValue>
	tables: Array<{ headers: string[]; rows: string[][] }>
}

function numberValue(value: string | number | null | undefined) {
	const parsed = Number(String(value ?? "").replace(/[^\d.-]/g, ""))
	return Number.isFinite(parsed) ? parsed : 0
}

function money(value: number) {
	return Math.max(value, 0).toFixed(2)
}

function normalizedHeader(value: string) {
	return value
		.toLowerCase()
		.replace(/[^a-z0-9]+/g, " ")
		.trim()
}

function findColumn(headers: string[], aliases: string[]) {
	const normalizedAliases = aliases.map(normalizedHeader)
	return headers.findIndex(header => {
		const normalized = normalizedHeader(header)
		return normalizedAliases.some(alias => normalized === alias || normalized.includes(alias))
	})
}

export function createSalesInvoiceEditorLine(
	overrides: Partial<SalesInvoiceEditorLine> = {}
): SalesInvoiceEditorLine {
	return {
		id: overrides.id ?? `line-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
		productServiceId: overrides.productServiceId ?? "",
		productServiceName: overrides.productServiceName ?? "",
		unit: overrides.unit ?? "unit",
		description: overrides.description ?? "",
		quantity: overrides.quantity ?? "1",
		unitPrice: overrides.unitPrice ?? "0.00",
		discountAmount: overrides.discountAmount ?? "0.00",
		taxConfigId: overrides.taxConfigId ?? "",
		vatInclusive: overrides.vatInclusive ?? true,
	}
}

export function calculateInvoiceEditorTotals(
	lines: SalesInvoiceEditorLine[],
	adjustments: SalesInvoiceAdjustments,
	taxOptions: InvoiceTaxOption[] = []
) {
	const gross = lines.reduce(
		(total, line) =>
			total + Math.max(numberValue(line.quantity), 0) * Math.max(numberValue(line.unitPrice), 0),
		0
	)
	const lineDiscount = lines.reduce(
		(total, line) => total + Math.max(numberValue(line.discountAmount), 0),
		0
	)
	const lineTaxTotals = lines.reduce(
		(total, line) => {
			const tax = taxOptions.find(option => option.id === line.taxConfigId)
			const taxable = Math.max(
				numberValue(line.quantity) * numberValue(line.unitPrice) - numberValue(line.discountAmount),
				0
			)
			if (tax && tax.taxType !== "vatable") {
				if (tax?.taxType === "zero_rated") total.zeroRated += taxable
				else total.exempt += taxable
				return total
			}
			const rate = tax ? Math.max(numberValue(tax.rate), 0) : 0.12
			if (line.vatInclusive) {
				const net = rate > 0 ? taxable / (1 + rate) : taxable
				total.vatable += net
				total.vat += taxable - net
				total.total += taxable
			} else {
				total.vatable += taxable
				total.vat += taxable * rate
				total.total += taxable + taxable * rate
			}
			return total
		},
		{ vatable: 0, exempt: 0, zeroRated: 0, vat: 0, total: 0 }
	)
	const totalSalesVatInclusive = taxOptions.length
		? lineTaxTotals.total
		: Math.max(gross - lineDiscount, 0)
	const vatAmount = taxOptions.length
		? lineTaxTotals.vat
		: totalSalesVatInclusive > 0
			? totalSalesVatInclusive - totalSalesVatInclusive / 1.12
			: 0
	const amountNetOfVat = Math.max(totalSalesVatInclusive - vatAmount, 0)
	const scPwdDiscount = Math.max(numberValue(adjustments.scPwdDiscount), 0)
	const withholdingTax = Math.max(numberValue(adjustments.withholdingTax), 0)
	const enteredAdditionalVat = Math.max(numberValue(adjustments.additionalVat), 0)
	const additionalVat = enteredAdditionalVat > 0 ? enteredAdditionalVat : vatAmount
	const amountDue = Math.max(amountNetOfVat - scPwdDiscount - withholdingTax, 0)

	return {
		grossAmount: money(gross),
		lineDiscount: money(lineDiscount),
		vatableSales: money(taxOptions.length ? lineTaxTotals.vatable : amountNetOfVat),
		vatExemptSales: money(taxOptions.length ? lineTaxTotals.exempt : 0),
		vatZeroRatedSales: money(taxOptions.length ? lineTaxTotals.zeroRated : 0),
		vatAmount: money(vatAmount),
		totalSalesVatInclusive: money(totalSalesVatInclusive),
		lessVat: money(vatAmount),
		amountNetOfVat: money(amountNetOfVat),
		scPwdDiscount: money(scPwdDiscount),
		withholdingTax: money(withholdingTax),
		amountDue: money(amountDue),
		additionalVat: money(additionalVat),
		totalAmountDue: money(amountDue + additionalVat),
	}
}

export function normalizeSalesInvoiceOcr(input: SalesInvoiceOcrInput) {
	const field = (key: string) => input.fields[key]?.value?.trim() ?? ""
	const table = input.tables.find(candidate => {
		const normalized = candidate.headers.map(normalizedHeader)
		return (
			normalized.some(header => header === "qty" || header.includes("quantity")) &&
			normalized.some(header => header.includes("article") || header.includes("description"))
		)
	})
	const headers = table?.headers ?? []
	const quantityColumn = findColumn(headers, ["qty", "quantity"])
	const unitColumn = findColumn(headers, ["unit"])
	const articleColumn = findColumn(headers, ["articles", "article", "description"])
	const unitPriceColumn = findColumn(headers, ["unit price", "price"])
	const amountColumn = findColumn(headers, ["amount", "total"])
	const lines = (table?.rows ?? [])
		.map((row, index) => {
			const description = articleColumn >= 0 ? (row[articleColumn]?.trim() ?? "") : ""
			const quantity = quantityColumn >= 0 ? numberValue(row[quantityColumn]) : 1
			const amount = amountColumn >= 0 ? numberValue(row[amountColumn]) : 0
			const extractedUnitPrice = unitPriceColumn >= 0 ? numberValue(row[unitPriceColumn]) : 0
			const unitPrice = extractedUnitPrice || (quantity > 0 ? amount / quantity : amount)
			if (!description && unitPrice <= 0) return null
			return createSalesInvoiceEditorLine({
				id: `ocr-line-${index + 1}`,
				unit: unitColumn >= 0 ? row[unitColumn]?.trim() || "unit" : "unit",
				description,
				productServiceName: description,
				quantity: String(quantity || 1),
				unitPrice: money(unitPrice),
			})
		})
		.filter((line): line is SalesInvoiceEditorLine => line !== null)

	return {
		customerName: field("customer_name"),
		customerTin: field("customer_tin"),
		customerAddress: field("customer_address"),
		transactionDate: field("document_date"),
		businessStyle: field("business_style"),
		terms: field("terms"),
		oscaPwdIdNo: field("osca_pwd_id_no"),
		cardholderSignature: field("cardholder_signature"),
		scPwdDiscount: money(numberValue(field("sc_pwd_discount"))),
		withholdingTax: money(numberValue(field("withholding_tax"))),
		additionalVat: money(numberValue(field("additional_vat"))),
		invoiceNumber: field("invoice_number"),
		vatableSales: money(numberValue(field("vatable_sales"))),
		vatExemptSales: money(numberValue(field("vat_exempt_sales"))),
		vatZeroRatedSales: money(numberValue(field("vat_zero_rated_sales"))),
		vatAmount: money(numberValue(field("vat_amount"))),
		totalSalesVatInclusive: money(
			numberValue(field("total_sales_vat_inclusive") || field("total_amount"))
		),
		totalAmountDue: money(numberValue(field("total_amount_due") || field("total_amount"))),
		lines,
	}
}
