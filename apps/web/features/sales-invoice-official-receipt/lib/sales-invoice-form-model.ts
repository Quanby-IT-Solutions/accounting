import type { WithholdingTaxAllocation } from "@repo/contracts"
import {
	calculateInvoiceAmounts,
	invoiceMoney,
	parseInvoiceMoneyCents,
} from "@repo/contracts/invoice-calculation"
import {
	commitStatutoryBenefitUsage,
	createStatutoryBenefitState,
	resolveStatutoryLineBenefit,
	STATUTORY_POLICY_VERSION,
	type StatutoryBenefitDecision,
	type StatutoryBenefitStateInput,
	type StatutoryDiscountClassification,
} from "@repo/contracts/statutory-benefits"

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
	vatExemptionRate?: string
	sourceAmount?: string
	preDiscountTaxConfigId?: string
	preDiscountAmount?: string
	excludeFromStatutoryBenefit?: boolean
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

const withholdingClasses = [
	{ taxType: "vatable", label: "VATable sales" },
	{ taxType: "vat_exempt", label: "VAT-exempt sales" },
	{ taxType: "zero_rated", label: "Zero-rated sales" },
] as const

export function resolveInvoiceWithholdingAllocation(
	withholdingTax: string,
	lines: readonly { taxType?: string | null; revenueAmount: string }[],
	entered: WithholdingTaxAllocation
) {
	const noAllocation = { classes: [], allocation: null, error: null }
	const total = parseInvoiceMoneyCents(withholdingTax)
	if (total === null || total === 0n) return noAllocation

	const revenue = new Map<string, bigint>()
	for (const { taxType, revenueAmount } of lines) {
		const amount = parseInvoiceMoneyCents(revenueAmount)
		if (!taxType || amount === null || !withholdingClasses.some(row => row.taxType === taxType))
			return noAllocation
		revenue.set(taxType, (revenue.get(taxType) ?? 0n) + amount)
	}
	const classes = withholdingClasses.filter(({ taxType }) => revenue.has(taxType))
	if (classes.length < 2) return noAllocation

	const allocation: WithholdingTaxAllocation = {}
	let allocated = 0n
	for (const taxType of Object.keys(entered) as (keyof WithholdingTaxAllocation)[]) {
		const value = entered[taxType]?.trim()
		if (!value) continue
		const amount = parseInvoiceMoneyCents(value)
		const cap = revenue.get(taxType)
		if (amount === null || (amount > 0n && (cap === undefined || amount > cap))) {
			return {
				classes,
				allocation: null,
				error: "Use amounts within each invoice tax class’s sales, net of VAT and discounts.",
			}
		}
		if (amount > 0n) allocation[taxType] = invoiceMoney(amount)
		allocated += amount
	}
	if (allocated === 0n) return { classes, allocation: null, error: null }
	return allocated === total
		? { classes, allocation, error: null }
		: {
				classes,
				allocation: null,
				error: "Withholding by tax class must add up to the total withholding tax.",
			}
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

/** The "Walk-in Customer" older companies were given. New invoices leave the buyer blank instead. */
export function isAutomaticWalkIn(name: string | null | undefined) {
	return customerText(name) === "walk-in customer"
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

/** A line the user has started. Quantity alone still blocks an empty save. */
export function isEnteredSalesInvoiceLine(
	line: Pick<
		SalesInvoiceEditorLine,
		"productServiceId" | "productServiceName" | "description" | "quantity" | "unitPrice"
	>
) {
	return [
		line.productServiceId,
		line.productServiceName,
		line.description,
		line.quantity,
		line.unitPrice,
	].some(value => value.trim() !== "")
}

/**
 * A product row for print and preview. A typed quantity with no item and no
 * price is not yet a product, and a blank starter line is not either.
 */
export function isVisibleSalesInvoiceLine(
	line: Pick<
		SalesInvoiceEditorLine,
		"productServiceId" | "productServiceName" | "description" | "unitPrice"
	>
) {
	return [line.productServiceId, line.productServiceName, line.description, line.unitPrice].some(
		value => value.trim() !== ""
	)
}

export function createSalesInvoiceEditorLine(
	overrides: Partial<SalesInvoiceEditorLine> = {}
): SalesInvoiceEditorLine {
	return {
		id: overrides.id ?? `line-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
		productServiceId: overrides.productServiceId ?? "",
		productServiceName: overrides.productServiceName ?? "",
		unit: overrides.unit ?? "",
		description: overrides.description ?? "",
		quantity: overrides.quantity ?? "",
		unitPrice: overrides.unitPrice ?? "",
		discountAmount: overrides.discountAmount ?? "",
		taxConfigId: overrides.taxConfigId ?? "",
		vatInclusive: overrides.vatInclusive ?? true,
		...(overrides.vatExemptionRate !== undefined
			? { vatExemptionRate: overrides.vatExemptionRate }
			: {}),
		...(overrides.sourceAmount !== undefined ? { sourceAmount: overrides.sourceAmount } : {}),
		...(overrides.excludeFromStatutoryBenefit !== undefined
			? { excludeFromStatutoryBenefit: overrides.excludeFromStatutoryBenefit }
			: {}),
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
		statutoryDiscountEligible?: boolean
		statutoryBenefits?: {
			stateInput: StatutoryBenefitStateInput
			items: readonly {
				id: string
				type: string
				statutoryDiscountClassification?: StatutoryDiscountClassification | null
			}[]
		}
	}
) {
	const sellerIsNonVat = invoiceSettings?.sellerIsNonVat === true
	const eligible = invoiceSettings?.statutoryDiscountEligible === true
	const prepared = lines.map(line => {
		const tax = taxOptions.find(
			option => option.id === (invoiceSettings?.taxConfigId || line.taxConfigId)
		)
		const inclusive = invoiceSettings
			? invoiceSettings.priceBasis === "inclusive"
			: line.vatInclusive
		const fallbackTaxType = sellerIsNonVat
			? "non_vat"
			: unconfiguredTaxRate > 0
				? "vatable"
				: invoiceSettings
					? null
					: "non_vat"
		return {
			quantity: line.quantity,
			unitPrice: line.unitPrice,
			// A blank discount is zero. It is not a sample amount the user must clear.
			discountAmount: line.discountAmount.trim() ? line.discountAmount : "0",
			taxType: tax?.taxType ?? fallbackTaxType,
			taxRate: tax?.rate ?? String(unconfiguredTaxRate),
			vatInclusive: inclusive,
			...(invoiceSettings?.historicalRecord
				? {
						recordedVatAmount: sellerIsNonVat ? "0" : invoiceSettings.recordedVatAmounts?.[line.id],
					}
				: {}),
			...(eligible
				? { vatExemptionRate: sellerIsNonVat || !inclusive ? "0" : line.vatExemptionRate }
				: {}),
		}
	})
	const benefitDecisions: StatutoryBenefitDecision[] = []
	const benefitErrors: string[] = []
	const request = !invoiceSettings?.historicalRecord
		? invoiceSettings?.statutoryBenefits
		: undefined
	const state = request ? createStatutoryBenefitState(request.stateInput) : null
	if (state) benefitErrors.push(...state.errors)
	if (
		request &&
		(!request.stateInput.beneficiaryType || !request.stateInput.beneficiaryIdNo?.trim())
	)
		benefitErrors.push(
			"Select the beneficiary identification type and enter its ID number before applying statutory benefits."
		)
	const selected =
		state && request
			? prepared.map((line, index) => {
					const source = lines[index]!
					const item = request.items.find(item => item.id === source.productServiceId)
					const ordinary = calculateInvoiceAmounts({
						sellerIsNonVat,
						lines: [{ ...line, discountAmount: "0.00" }],
					})
					const decision: StatutoryBenefitDecision = ordinary.isComplete
						? resolveStatutoryLineBenefit(
								{
									lineNo: index + 1,
									productServiceId: item ? Number(item.id) : null,
									productType:
										item && ["product", "service", "fee"].includes(item.type.toLowerCase())
											? (item.type.toLowerCase() as "product" | "service" | "fee")
											: undefined,
									classification: item?.statutoryDiscountClassification,
									quantity: source.quantity,
									grossSalesVatInclusive: ordinary.lines[0]!.grossSalesVatInclusive,
									excludeFromStatutoryBenefit: source.excludeFromStatutoryBenefit,
								},
								state
							)
						: {
								lineNo: index + 1,
								status: "verification_required",
								reason:
									"Complete the line's ordinary price and tax treatment before checking benefits.",
								policyVersion: STATUTORY_POLICY_VERSION,
							}
					if (decision.status === "verification_required")
						benefitErrors.push(`Line ${index + 1}: ${decision.reason}`)
					if (decision.benefit) {
						const originalTax = taxOptions.find(
							tax => tax.id === (invoiceSettings?.taxConfigId || source.taxConfigId)
						)
						if (!originalTax) {
							const reason = "Select the original tax treatment before applying statutory benefits."
							benefitDecisions.push({
								...decision,
								status: "verification_required",
								benefit: undefined,
								reason,
							})
							benefitErrors.push(`Line ${index + 1}: ${reason}`)
							return line
						}
						const candidate = calculateInvoiceAmounts({
							sellerIsNonVat,
							lines: [{ ...line, statutoryBenefit: decision.benefit }],
						})
						if (candidate.lines[0]?.benefit) {
							commitStatutoryBenefitUsage(state, decision)
							const actual = candidate.lines[0].benefit
							benefitDecisions.push(
								actual?.discountSource === "regular_promotion"
									? {
											...decision,
											reason:
												Number(actual.vatExemptionAmount) > 0
													? "The higher regular promotion is applied; the verified programme's VAT exemption is retained."
													: "The higher regular promotion is applied with the verified programme's tax treatment.",
										}
									: decision
							)
							return { ...line, statutoryBenefit: decision.benefit }
						}
						benefitDecisions.push({
							...decision,
							status: "not_eligible",
							benefit: undefined,
							reason: "The ordinary promotion gives a better or equal total and was retained.",
						})
						return line
					}
					benefitDecisions.push(decision)
					return line
				})
			: prepared
	return {
		...calculateInvoiceAmounts({
			sellerIsNonVat,
			historicalRecord: invoiceSettings?.historicalRecord,
			statutoryDiscountEligible: request ? false : eligible,
			withholdingTax: adjustments.withholdingTax,
			lines: selected,
		}),
		benefitDecisions,
		benefitErrors: [...new Set(benefitErrors)],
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
	const recognized = new Set<"sales_invoice" | "service_invoice" | "commercial_invoice">()
	for (const candidate of candidates) {
		const text = candidate.trim().toLowerCase().replace(/[_-]+/g, " ")
		const match =
			/^(?:(?:non )?vat\s+)?(sales|service|commercial)\s+invoice(?:\s+(?:no\.?|number)\b.*)?$/.exec(
				text
			)
		if (match)
			recognized.add(
				match[1] === "service"
					? "service_invoice"
					: match[1] === "commercial"
						? "commercial_invoice"
						: "sales_invoice"
			)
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
