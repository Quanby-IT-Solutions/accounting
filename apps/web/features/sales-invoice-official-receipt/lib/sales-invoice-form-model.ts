import {
	INVOICE_OCR_FIELD_ALIASES,
	invoiceOcrAmountMismatch,
	invoiceOcrField,
	invoiceOcrLineReviewMessages,
	invoiceOcrLines,
	matchInvoiceOcrParty,
	normalizeInvoiceOcrDate,
	parseInvoiceOcrNumber,
} from "../../source-document-ocr/lib/invoice-ocr-mapping"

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

export type InvoiceCustomerIdentity = {
	customerId: string
	customerName: string
	customerTin: string
	customerAddress: string
}

export type InvoiceCustomerOption = {
	id: string
	name: string
	customerNo?: string
	tin?: string | null
	address?: string | null
	status: string
	arStatus?: string | null
}

function customerText(value: string | null | undefined) {
	return value?.trim().toLowerCase() ?? ""
}

function customerTin(value: string | null | undefined) {
	const text = customerText(value)
	return /^[\d\s-]+$/.test(text) ? text.replace(/\D/g, "") : text
}

export function selectInvoiceCustomer<T extends InvoiceCustomerIdentity>(
	current: T,
	customer: InvoiceCustomerOption
): T {
	return {
		...current,
		customerId: customer.id,
		customerName: customer.name,
		customerTin: customer.tin ?? "",
		customerAddress: customer.address ?? "",
	}
}

export function editInvoiceCustomerName<T extends InvoiceCustomerIdentity>(
	current: T,
	name: string,
	customers: readonly InvoiceCustomerOption[]
): T {
	const bound = customers.find(customer => customer.id === current.customerId)
	const changedIdentity =
		Boolean(current.customerId) &&
		customerText(name) !== customerText(bound?.name ?? current.customerName)
	return {
		...current,
		customerName: name,
		...(changedIdentity ? { customerId: "", customerTin: "", customerAddress: "" } : {}),
	}
}

export function findInvoiceCustomerForSubmit<T extends InvoiceCustomerOption>(
	current: InvoiceCustomerIdentity,
	customers: readonly T[]
): { customer?: T; ambiguous: boolean } {
	const name = customerText(current.customerName)
	if (!name) return { ambiguous: false }
	const matchesIdentity = (customer: T) =>
		customerText(customer.name) === name || customerText(customer.customerNo) === name
	const eligible = (customer: T) =>
		customerText(customer.status) === "active" && customerText(customer.arStatus) !== "blocked"
	const compatible = (customer: T) =>
		(!customerText(current.customerTin) ||
			customerTin(current.customerTin) === customerTin(customer.tin)) &&
		(!customerText(current.customerAddress) ||
			customerText(current.customerAddress) === customerText(customer.address))
	const selected = customers.find(customer => customer.id === current.customerId)
	if (selected && eligible(selected) && matchesIdentity(selected) && compatible(selected))
		return { customer: selected, ambiguous: false }
	const named = customers.filter(matchesIdentity)
	const matching = named.filter(customer => eligible(customer) && compatible(customer))
	if (matching.length === 1) return { customer: matching[0], ambiguous: false }
	return {
		ambiguous: named.length > 0,
	}
}

type OcrValue = {
	value: string | null
	source?: string
}

export type SalesInvoiceOcrInput = {
	fields: Record<string, OcrValue>
	tables: Array<{ headers: string[]; rows: string[][] }>
	extractedText?: string
}

function numberValue(value: string | number | null | undefined) {
	const parsed = Number(String(value ?? "").replace(/[^\d.-]/g, ""))
	return Number.isFinite(parsed) ? parsed : 0
}

function money(value: number) {
	return Math.max(value, 0).toFixed(2)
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
	taxOptions: InvoiceTaxOption[] = [],
	unconfiguredTaxRate = 0.12,
	invoiceSettings?: {
		taxConfigId: string
		priceBasis: "inclusive" | "exclusive"
		sellerIsNonVat?: boolean
		historicalRecord?: boolean
		recordedVatAmounts?: Record<string, string>
	}
) {
	const sellerIsNonVat = invoiceSettings?.sellerIsNonVat === true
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
			const tax = taxOptions.find(
				option => option.id === (invoiceSettings?.taxConfigId || line.taxConfigId)
			)
			const taxable = Math.max(
				numberValue(line.quantity) * numberValue(line.unitPrice) - numberValue(line.discountAmount),
				0
			)
			if (invoiceSettings?.historicalRecord) {
				const vat = sellerIsNonVat
					? 0
					: Math.max(numberValue(invoiceSettings.recordedVatAmounts?.[line.id]), 0)
				const inclusive = invoiceSettings.priceBasis === "inclusive"
				const base = Math.max(taxable - (inclusive ? vat : 0), 0)
				if (tax?.taxType === "vatable") total.vatable += base
				else if (tax?.taxType === "zero_rated") total.zeroRated += base
				else total.exempt += base
				if (tax?.taxType === "non_vat") total.nonVat += base
				else if (tax?.taxType === "vat_exempt" || tax?.taxType === "out_of_scope")
					total.exemptNonVat += base
				total.vat += vat
				total.total += taxable + (inclusive ? 0 : vat)
				return total
			}
			if (sellerIsNonVat || (tax && tax.taxType !== "vatable")) {
				if (tax?.taxType === "zero_rated") total.zeroRated += taxable
				else total.exempt += taxable
				if (tax?.taxType === "non_vat") total.nonVat += taxable
				else if (tax?.taxType === "vat_exempt" || tax?.taxType === "out_of_scope")
					total.exemptNonVat += taxable
				total.total += taxable
				return total
			}
			const rate = tax ? Math.max(numberValue(tax.rate), 0) : unconfiguredTaxRate
			if (invoiceSettings ? invoiceSettings.priceBasis === "inclusive" : line.vatInclusive) {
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
		{ vatable: 0, exempt: 0, zeroRated: 0, vat: 0, total: 0, nonVat: 0, exemptNonVat: 0 }
	)
	const totalSalesVatInclusive = taxOptions.length
		? lineTaxTotals.total
		: Math.max(gross - lineDiscount, 0)
	const vatAmount = sellerIsNonVat
		? 0
		: taxOptions.length
			? lineTaxTotals.vat
			: totalSalesVatInclusive > 0
				? totalSalesVatInclusive - totalSalesVatInclusive / (1 + unconfiguredTaxRate)
				: 0
	const amountNetOfVat = Math.max(totalSalesVatInclusive - vatAmount, 0)
	const scPwdDiscount = Math.max(numberValue(adjustments.scPwdDiscount), 0)
	const withholdingTax = Math.max(numberValue(adjustments.withholdingTax), 0)
	const enteredAdditionalVat = Math.max(numberValue(adjustments.additionalVat), 0)
	const additionalVat = sellerIsNonVat
		? 0
		: enteredAdditionalVat > 0
			? enteredAdditionalVat
			: vatAmount
	const amountDue = Math.max(amountNetOfVat - scPwdDiscount - withholdingTax, 0)

	return {
		grossAmount: money(gross),
		lineDiscount: money(lineDiscount),
		vatableSales: money(
			sellerIsNonVat ? 0 : taxOptions.length ? lineTaxTotals.vatable : amountNetOfVat
		),
		vatExemptSales: money(taxOptions.length ? lineTaxTotals.exempt : 0),
		nonVatSales: money(lineTaxTotals.nonVat),
		exemptSales: money(lineTaxTotals.exemptNonVat),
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
	const field = (...keys: string[]) => invoiceOcrField(input, ...keys)
	const amount = (...keys: string[]) => {
		const parsed = parseInvoiceOcrNumber(field(...keys))
		return parsed === null || parsed < 0 ? "" : parsed.toFixed(2)
	}
	const rawDate = field(...INVOICE_OCR_FIELD_ALIASES.document_date)
	const rawDueDate = field(...INVOICE_OCR_FIELD_ALIASES.due_date)
	return {
		documentType: invoiceOcrDocumentType(input),
		lineReviewMessages: invoiceOcrLineReviewMessages(input),
		salesType: invoiceOcrSalesType(input),
		customerName: field(...INVOICE_OCR_FIELD_ALIASES.customer_name),
		customerTin: field(...INVOICE_OCR_FIELD_ALIASES.customer_tin),
		customerAddress: field(...INVOICE_OCR_FIELD_ALIASES.customer_address),
		transactionDate: normalizeInvoiceOcrDate(rawDate),
		dueDate: normalizeInvoiceOcrDate(rawDueDate),
		dateNeedsReview: Boolean(rawDate && !normalizeInvoiceOcrDate(rawDate)),
		dueDateNeedsReview: Boolean(rawDueDate && !normalizeInvoiceOcrDate(rawDueDate)),
		businessStyle: field("business_style"),
		terms: field(...INVOICE_OCR_FIELD_ALIASES.terms),
		oscaPwdIdNo: field("osca_pwd_id_no"),
		cardholderSignature: field("cardholder_signature"),
		scPwdDiscount: amount("sc_pwd_discount"),
		withholdingTax: amount("withholding_tax"),
		additionalVat: amount("additional_vat"),
		invoiceNumber: field(...INVOICE_OCR_FIELD_ALIASES.invoice_number),
		vatableSales: amount("vatable_sales"),
		vatExemptSales: amount("vat_exempt_sales"),
		vatZeroRatedSales: amount("vat_zero_rated_sales"),
		vatAmount: amount(...INVOICE_OCR_FIELD_ALIASES.vat_amount),
		totalSalesVatInclusive: amount("total_sales_vat_inclusive", "total_amount"),
		totalAmountDue: amount("total_amount_due", "total_amount"),
		lines: invoiceOcrLines(input).map((line, index) =>
			createSalesInvoiceEditorLine({
				id: `ocr-line-${index + 1}`,
				...line,
				unit: line.unit,
				productServiceName: line.description,
			})
		),
	}
}

export function reconcileSalesInvoiceOcrCustomer<
	T extends {
		customerId: string
		customerName: string
		customerTin: string
		customerAddress: string
	},
>(
	current: T,
	customers: Array<{
		id: string
		name: string
		tin?: string | null
		address?: string | null
		status: string
	}>
): T {
	if (current.customerId) return current
	const customer = matchInvoiceOcrParty(
		customers.filter(item => item.status === "Active"),
		current.customerName,
		current.customerTin
	)
	if (!customer) return current
	return {
		...current,
		customerId: customer.id,
		customerName: current.customerName || customer.name,
		customerTin: current.customerTin || customer.tin || "",
		customerAddress: current.customerAddress || customer.address || "",
	}
}

export function invoiceOcrDocumentType(input: SalesInvoiceOcrInput) {
	const candidates = [
		invoiceOcrField(
			input,
			"invoice_document_type",
			"invoice_type",
			"document_type",
			"document_title"
		),
		...(input.extractedText ?? "").split(/\r?\n/),
	]
	const recognized = new Set<"sales_invoice" | "service_invoice">()
	for (const candidate of candidates) {
		const text = candidate.trim().toLowerCase().replace(/[_-]+/g, " ")
		const match =
			/^(?:(?:non )?vat\s+)?(sales|service)\s+invoice(?:\s+(?:no\.?|number)\b.*)?$/.exec(text)
		if (match) recognized.add(match[1] === "service" ? "service_invoice" : "sales_invoice")
	}
	return recognized.size === 1 ? [...recognized][0]! : null
}

export function invoiceOcrSalesType(input: SalesInvoiceOcrInput) {
	const selected = invoiceOcrField(input, "sales_type", "payment_method", "payment_type")
	// Selected checkbox fields have already been verified geometrically by the
	// extractor. Unselected CASH / CHARGE labels in the text are not selections.
	if (/^(?:cash(?: sales)?|cod)$/i.test(selected.trim())) return "cash"
	if (/^(?:credit|charge)(?: sales)?$/i.test(selected.trim())) return "credit"
	const candidates = [
		selected,
		invoiceOcrField(input, "payment_terms", "terms"),
		...(input.extractedText ?? "").split(/\r?\n/),
	]
	const recognized = new Set<"cash" | "credit">()
	for (const candidate of candidates) {
		const text = candidate
			.trim()
			.toLowerCase()
			.replace(/[_-]+/g, " ")
			.replace(/^(?:payment terms|payment type|sales type|terms)\s*:\s*/, "")
		if (/^(?:cash(?: sales| invoice| on delivery| on pickup)?|cod)$/.test(text))
			recognized.add("cash")
		if (
			/^(?:credit(?: sales| invoice)?|charge(?: sales| invoice)?|net\s*\d+(?:\s+days?)?|\d+\s+days?)$/.test(
				text
			)
		)
			recognized.add("credit")
	}
	return recognized.size === 1 ? [...recognized][0]! : null
}

export function inferInvoiceOcrTax(
	lines: SalesInvoiceEditorLine[],
	source: { total: string; vat: string },
	input?: SalesInvoiceOcrInput
) {
	if (!lines.length || !source.total || !source.vat || Number(source.vat) <= 0) return null
	if (lines.some(line => !line.quantity || !line.unitPrice)) return null
	if (
		input &&
		["vat_exempt_sales", "vat_zero_rated_sales"].some(key => {
			const raw = invoiceOcrField(input, key)
			return raw !== "" && parseInvoiceOcrNumber(raw) !== 0
		})
	)
		return null
	const rawVatableSales = input ? invoiceOcrField(input, "vatable_sales") : ""
	const vatableSales = parseInvoiceOcrNumber(rawVatableSales)
	if (rawVatableSales && (vatableSales === null || vatableSales < 0)) return null
	const lineTotal = lines.reduce(
		(sum, line) =>
			sum + Number(line.quantity) * Number(line.unitPrice) - Number(line.discountAmount),
		0
	)
	const vat = Number(source.vat)
	if (!Number.isFinite(lineTotal) || !Number.isFinite(vat) || lineTotal <= 0) return null
	const matchesPrintedBase = (base: number) =>
		!rawVatableSales || !invoiceOcrAmountMismatch(base, String(vatableSales))
	if (!invoiceOcrAmountMismatch(lineTotal + vat, source.total) && matchesPrintedBase(lineTotal))
		return { priceBasis: "exclusive" as const, rate: vat / lineTotal }
	if (
		vat < lineTotal &&
		!invoiceOcrAmountMismatch(lineTotal, source.total) &&
		matchesPrintedBase(lineTotal - vat)
	)
		return { priceBasis: "inclusive" as const, rate: vat / (lineTotal - vat) }
	return null
}
