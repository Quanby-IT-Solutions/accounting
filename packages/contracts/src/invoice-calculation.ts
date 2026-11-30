import type {
	StatutoryDiscountBasis,
	StatutoryLineBenefit,
	StatutoryVatTreatment,
} from "./statutory-benefits.js"

export type InvoiceCalculationTaxType =
	"vatable" | "vat_exempt" | "zero_rated" | "non_vat" | "out_of_scope"
export interface InvoiceCalculationLineInput {
	quantity?: string | number | null
	unitPrice?: string | number | null
	discountAmount?: string | number | null
	taxType?: InvoiceCalculationTaxType | null
	taxRate?: string | number | null
	vatInclusive?: boolean
	recordedVatAmount?: string | number | null
	/** Verified original VAT rate before an eligible statutory exemption. */
	vatExemptionRate?: string | number | null
	/** Internal, verified per-item decision; invoice APIs must never accept this object. */
	statutoryBenefit?: StatutoryLineBenefit | null
}
export interface InvoiceCalculationInput {
	lines: readonly InvoiceCalculationLineInput[]
	sellerIsNonVat?: boolean
	historicalRecord?: boolean
	statutoryDiscountEligible?: boolean
	withholdingTax?: string | number | null
}

const SCALE = 1_000_000n
const MAX_CENTS = 9_999_999_999_999_999n
function divide(value: bigint, divisor: bigint) {
	return (value + divisor / 2n) / divisor
}
function decimal(value: string | number | null | undefined, digits: number): bigint | null {
	const text = String(value ?? "").trim()
	if (!new RegExp(`^\\d+(?:\\.\\d{1,${digits}})?$`).test(text)) return null
	const [whole = "0", fraction = ""] = text.split(".")
	if (whole.length > 14) return null
	return BigInt(whole) * 10n ** BigInt(digits) + BigInt(fraction.padEnd(digits, "0"))
}
export function invoiceMoney(value: bigint) {
	const negative = value < 0n
	const absolute = negative ? -value : value
	return `${negative ? "-" : ""}${absolute / 100n}.${String(absolute % 100n).padStart(2, "0")}`
}
export function parseInvoiceMoneyCents(value: string | number | null | undefined) {
	return decimal(value, 2)
}

export type InvoiceCalculatedBenefit = {
	discountRate: string | null
	discountSource?: "statutory" | "regular_promotion"
	statutoryDiscountRate?: string
	discountBase: string
	discountAmount: string
	vatExemptionRate: string | null
	vatExemptionAmount: string
	discountBasis: StatutoryDiscountBasis
	vatTreatment: StatutoryVatTreatment
	eligibleGrossAmount: string
	originalTaxType: InvoiceCalculationTaxType
	originalTaxRate: string
	originalVatInclusive: boolean
	originalDiscountAmount: string
	totalSalesVatInclusive: string
	lessVat: string
	amountNetOfVat: string
	discountBaseNetOfVat: string
	outputVat: string
	netAmount: string
	revenueAmount: string
	vatableSales: string
	vatExemptSales: string
	vatZeroRatedSales: string
	sourceDiscountAmount: string
	sourceNetAmount: string
}
const MONEY_FIELDS = [
	"grossAmount",
	"lineDiscount",
	"totalSalesVatInclusive",
	"lessVat",
	"amountNetOfVat",
	"discountBase",
	"scPwdDiscount",
	"vatableSales",
	"vatExemptSales",
	"nonVatSales",
	"exemptSales",
	"vatZeroRatedSales",
	"vatAmount",
	"netAmount",
] as const
type InvoiceMoneyField = (typeof MONEY_FIELDS)[number]
export type InvoiceAmountCalculation = Record<InvoiceMoneyField, string> & {
	isComplete: boolean
	errors: string[]
	lines: InvoiceCalculatedLine[]
	withholdingTax: string
	amountDue: string
	additionalVat: string
	totalAmountDue: string
}

function emptyLine() {
	return {
		isComplete: false,
		errors: [] as string[],
		quantity: "",
		unitPrice: "",
		grossAmount: "",
		grossSalesVatInclusive: "",
		vatBeforeDiscount: "",
		amountNetOfVat: "",
		discountAmount: "",
		discountBase: "",
		statutoryDiscount: "",
		revenueAmount: "",
		vatAmount: "",
		netAmount: "",
		totalAmount: "",
		taxType: null as InvoiceCalculationTaxType | null,
		vatInclusive: false,
		benefit: null as InvoiceCalculatedBenefit | null,
	}
}
export type InvoiceCalculatedLine = ReturnType<typeof emptyLine>

/** Decimal inputs, integer-cent calculations, and one rounding decision per line. */
export function calculateInvoiceAmounts(input: InvoiceCalculationInput): InvoiceAmountCalculation {
	if (!input.historicalRecord && input.lines.some(line => line.statutoryBenefit))
		return calculateBenefitInvoice(input)
	const errors: string[] = []
	const statutoryEligible = input.statutoryDiscountEligible === true && !input.historicalRecord
	const money = {
		grossAmount: 0n,
		lineDiscount: 0n,
		totalSalesVatInclusive: 0n,
		lessVat: 0n,
		amountNetOfVat: 0n,
		discountBase: 0n,
		scPwdDiscount: 0n,
		vatableSales: 0n,
		vatExemptSales: 0n,
		nonVatSales: 0n,
		exemptSales: 0n,
		vatZeroRatedSales: 0n,
		vatAmount: 0n,
		netAmount: 0n,
	}
	if (!input.lines.length) errors.push("Add at least one invoice line.")
	const lines: InvoiceCalculatedLine[] = input.lines.map((line, index) => {
		const output = emptyLine()
		const fail = (message: string) => output.errors.push(`Line ${index + 1}: ${message}`)
		const quantity = decimal(line.quantity, 4)
		const price = decimal(line.unitPrice, 2)
		const discount = decimal(line.discountAmount ?? "0", 2)
		const rate = decimal(line.taxRate, 6)
		if (quantity === null || quantity <= 0n || quantity >= 100_000_000_000_000n)
			fail("enter a positive quantity below ten billion with at most four decimal places.")
		if (price === null) fail("enter a valid unit price with at most two decimal places.")
		if (discount === null) fail("enter a valid nonnegative line discount.")
		if (!input.sellerIsNonVat && !line.taxType)
			fail("confirm the tax treatment before calculating VAT.")
		if (
			!input.historicalRecord &&
			!statutoryEligible &&
			line.taxType === "vatable" &&
			(rate === null || rate > SCALE)
		)
			fail("confirm a valid VAT rate.")
		if (input.sellerIsNonVat && (line.taxType === "vatable" || line.taxType === "zero_rated"))
			fail("a NON-VAT seller cannot charge VAT or issue a zero-rated VAT sale.")
		if (output.errors.length || quantity === null || price === null || discount === null) {
			errors.push(...output.errors)
			return output
		}
		const gross = divide(quantity * price, 10_000n)
		if (gross > MAX_CENTS) fail("the line amount exceeds the supported monetary limit.")
		if (discount > gross) fail("the line discount cannot exceed its gross amount.")
		let beforeVat = 0n,
			afterVat = 0n,
			base = gross,
			discountBase = discount
		let faceDiscount = discount,
			statutory = 0n
		const inclusive = input.sellerIsNonVat ? false : line.vatInclusive !== false
		const taxType = line.taxType ?? null
		if (input.historicalRecord) {
			const recorded = decimal(line.recordedVatAmount, 2)
			if (recorded === null) fail("confirm the VAT amount recorded on the original invoice.")
			else if (input.sellerIsNonVat && recorded > 0n)
				fail("a NON-VAT original invoice cannot contain VAT.")
			else {
				const remaining = gross >= discount ? gross - discount : 0n
				if (inclusive && recorded > remaining)
					fail("recorded VAT exceeds the original line amount.")
				else {
					afterVat = recorded
					beforeVat = remaining > 0n ? divide(gross * recorded, remaining) : 0n
					base = inclusive ? gross - beforeVat : gross
					discountBase = inclusive ? discount - (beforeVat - recorded) : discount
				}
			}
		} else if (statutoryEligible) {
			const originalRate = decimal(line.vatExemptionRate, 6)
			if (!input.sellerIsNonVat && inclusive && (originalRate === null || originalRate > SCALE))
				fail("verify the original VAT rate before applying the statutory exemption.")
			else {
				base =
					!input.sellerIsNonVat && inclusive && originalRate !== null
						? divide(gross * SCALE, SCALE + originalRate)
						: gross
				beforeVat = input.sellerIsNonVat || !inclusive ? 0n : gross - base
				statutory = divide(base * 20n, 100n)
				discountBase = statutory
				faceDiscount = statutory + beforeVat
			}
		} else if (!input.sellerIsNonVat && taxType === "vatable" && rate !== null) {
			if (inclusive) {
				base = divide(gross * SCALE, SCALE + rate)
				const afterBase = divide((gross - discount) * SCALE, SCALE + rate)
				beforeVat = gross - base
				discountBase = base - afterBase
				afterVat = gross - discount - afterBase
			} else {
				beforeVat = divide(gross * rate, SCALE)
				afterVat = divide((gross - discount) * rate, SCALE)
			}
		}
		if (output.errors.length) {
			errors.push(...output.errors)
			return output
		}
		const revenue = base - discountBase
		const total = revenue + afterVat
		const inclusiveGross = base + beforeVat
		if (total > MAX_CENTS || inclusiveGross > MAX_CENTS) {
			fail("the line amount exceeds the supported monetary limit.")
			errors.push(...output.errors)
			return output
		}
		money.grossAmount += gross
		money.lineDiscount += faceDiscount
		money.totalSalesVatInclusive += inclusiveGross
		money.lessVat += beforeVat
		money.amountNetOfVat += base
		money.discountBase += discountBase
		money.scPwdDiscount += statutory
		money.vatAmount += afterVat
		money.netAmount += total
		if (
			statutoryEligible ||
			taxType === "vat_exempt" ||
			taxType === "non_vat" ||
			taxType === "out_of_scope" ||
			input.sellerIsNonVat ||
			!taxType
		)
			money.vatExemptSales += revenue
		else if (taxType === "zero_rated") money.vatZeroRatedSales += revenue
		else money.vatableSales += revenue
		if (taxType === "non_vat") money.nonVatSales += revenue
		if (statutoryEligible || taxType === "vat_exempt" || taxType === "out_of_scope")
			money.exemptSales += revenue
		return {
			isComplete: true,
			errors: [],
			quantity: `${quantity / 10_000n}.${String(quantity % 10_000n).padStart(4, "0")}`,
			unitPrice: invoiceMoney(price),
			grossAmount: invoiceMoney(gross),
			grossSalesVatInclusive: invoiceMoney(inclusiveGross),
			vatBeforeDiscount: invoiceMoney(beforeVat),
			amountNetOfVat: invoiceMoney(base),
			discountAmount: invoiceMoney(faceDiscount),
			discountBase: invoiceMoney(discountBase),
			statutoryDiscount: invoiceMoney(statutory),
			revenueAmount: invoiceMoney(revenue),
			vatAmount: invoiceMoney(afterVat),
			netAmount: invoiceMoney(inclusive ? total : revenue),
			totalAmount: invoiceMoney(total),
			taxType: statutoryEligible ? ("vat_exempt" as const) : taxType,
			vatInclusive: inclusive,
			benefit: null,
		}
	})
	const withholding = decimal(input.withholdingTax ?? "0", 2)
	if (withholding === null) errors.push("Enter a valid nonnegative withholding-tax amount.")
	const baseAfterDiscount = money.amountNetOfVat - money.discountBase
	if (withholding !== null && withholding > baseAfterDiscount)
		errors.push("Withholding tax cannot exceed the invoice amount net of VAT and discounts.")
	if (Object.values(money).some(value => value > MAX_CENTS))
		errors.push("The invoice exceeds the supported monetary limit.")
	const complete = errors.length === 0
	const formatted = Object.fromEntries(
		Object.entries(money).map(([key, value]) => [key, complete ? invoiceMoney(value) : ""])
	) as Record<keyof typeof money, string>
	return {
		...formatted,
		isComplete: complete,
		errors,
		lines,
		withholdingTax: complete ? invoiceMoney(withholding ?? 0n) : "",
		amountDue: complete ? invoiceMoney(baseAfterDiscount - (withholding ?? 0n)) : "",
		additionalVat: complete ? invoiceMoney(money.vatAmount) : "",
		totalAmountDue: complete ? invoiceMoney(money.netAmount - (withholding ?? 0n)) : "",
	}
}

function calculateBenefitInvoice(input: InvoiceCalculationInput): InvoiceAmountCalculation {
	const totals = Object.fromEntries(MONEY_FIELDS.map(key => [key, 0n])) as Record<
		InvoiceMoneyField,
		bigint
	>
	const errors: string[] = []
	const lines = input.lines.map((line, index) => {
		const ordinary = calculateInvoiceAmounts({
			lines: [{ ...line, statutoryBenefit: null }],
			sellerIsNonVat: input.sellerIsNonVat,
		})
		let selected = ordinary
		if (ordinary.isComplete && line.statutoryBenefit) {
			selected = calculateBenefitLine(line, ordinary, input.sellerIsNonVat === true)
		}
		if (!selected.isComplete) {
			errors.push(...selected.errors.map(error => error.replace(/^Line 1:/, `Line ${index + 1}:`)))
		} else {
			for (const key of MONEY_FIELDS) totals[key] += parseInvoiceMoneyCents(selected[key])!
		}
		return selected.lines[0] ?? emptyLine()
	})
	const withholding = parseInvoiceMoneyCents(input.withholdingTax ?? "0")
	if (withholding === null) errors.push("Enter a valid nonnegative withholding-tax amount.")
	const netBase = totals.amountNetOfVat - totals.discountBase
	if (withholding !== null && withholding > netBase)
		errors.push("Withholding tax cannot exceed the invoice amount net of VAT and discounts.")
	if (Object.values(totals).some(value => value > MAX_CENTS))
		errors.push("The invoice exceeds the supported monetary limit.")
	const complete = errors.length === 0
	return {
		...(Object.fromEntries(
			MONEY_FIELDS.map(key => [key, complete ? invoiceMoney(totals[key]) : ""])
		) as Record<InvoiceMoneyField, string>),
		isComplete: complete,
		errors,
		lines,
		withholdingTax: complete ? invoiceMoney(withholding ?? 0n) : "",
		amountDue: complete ? invoiceMoney(netBase - (withholding ?? 0n)) : "",
		additionalVat: complete ? invoiceMoney(totals.vatAmount) : "",
		totalAmountDue: complete ? invoiceMoney(totals.netAmount - (withholding ?? 0n)) : "",
	}
}

function calculateBenefitLine(
	line: InvoiceCalculationLineInput,
	ordinary: InvoiceAmountCalculation,
	sellerIsNonVat: boolean
): InvoiceAmountCalculation {
	const benefit = line.statutoryBenefit!
	const fail = (message: string): InvoiceAmountCalculation => ({
		...ordinary,
		isComplete: false,
		errors: [`Line 1: ${message}`],
		lines: [{ ...ordinary.lines[0]!, isComplete: false, errors: [message] }],
	})
	const rate = decimal(benefit.rate, 6)
	const eligible = parseInvoiceMoneyCents(benefit.eligibleGrossAmount)
	if (rate === null || ![50_000n, 100_000n, 200_000n].includes(rate) || eligible === null)
		return fail("Confirm a supported statutory discount rate and eligible amount.")
	if (
		!["exempt", "discounted_vat", "preserve_original_vat"].includes(benefit.vatTreatment) ||
		!["net_of_vat", "retail_price"].includes(benefit.discountBasis)
	)
		return fail("Confirm the statutory VAT treatment and discount basis.")
	const undiscounted = calculateInvoiceAmounts({
		lines: [{ ...line, discountAmount: "0", statutoryBenefit: null }],
		sellerIsNonVat,
	})
	if (!undiscounted.isComplete) return undiscounted
	const original = undiscounted.lines[0]!
	const grossInclusive = parseInvoiceMoneyCents(undiscounted.totalSalesVatInclusive)!
	const originalBase = parseInvoiceMoneyCents(undiscounted.amountNetOfVat)!
	const originalVat = parseInvoiceMoneyCents(undiscounted.vatAmount)!
	const sourceGross = parseInvoiceMoneyCents(original.grossAmount)!
	if (eligible > grossInclusive)
		return fail("The eligible amount cannot exceed the original line price including VAT.")
	if (grossInclusive === 0n || eligible === 0n) return ordinary
	if (benefit.vatTreatment === "exempt" && eligible !== grossInclusive)
		return fail("Split eligible personal items and other purchases into separate invoice lines.")
	const eligibleBase = divide(originalBase * eligible, grossInclusive)
	const discountBasis = benefit.discountBasis === "retail_price" ? eligible : eligibleBase
	const minimumDiscount = divide(discountBasis * rate, SCALE)
	const ordinaryDiscount = parseInvoiceMoneyCents(line.discountAmount ?? "0")!
	const promotionNetOfVat = parseInvoiceMoneyCents(ordinary.discountBase)!
	// Covered exempt sales stay VAT-exempt when a higher promotion replaces the
	// statutory percentage (RR7-2010 s10, RR5-2017 s7.1, RR1-2023 s7).
	const selectedPromotion =
		benefit.vatTreatment === "exempt" &&
		benefit.recordedDiscountSelection !== "statutory" &&
		ordinaryDiscount > 0n &&
		promotionNetOfVat > minimumDiscount
	const statutoryDiscount = selectedPromotion ? promotionNetOfVat : minimumDiscount
	const originalType = original.taxType!
	const taxable = !sellerIsNonVat && originalType === "vatable"
	const taxRate = taxable ? decimal(line.taxRate, 6)! : 0n
	let total: bigint
	let revenue: bigint
	let outputVat: bigint
	let exemption = 0n
	let effectiveType = originalType
	if (benefit.vatTreatment === "exempt") {
		revenue = originalBase - statutoryDiscount
		outputVat = 0n
		total = revenue
		exemption = originalVat
		if (taxable) effectiveType = "vat_exempt"
	} else if (benefit.vatTreatment === "preserve_original_vat") {
		total = grossInclusive - statutoryDiscount
		outputVat = originalVat
		revenue = total - outputVat
	} else if (benefit.discountBasis === "net_of_vat") {
		revenue = originalBase - statutoryDiscount
		outputVat = taxable ? divide(revenue * taxRate, SCALE) : 0n
		total = revenue + outputVat
	} else {
		total = grossInclusive - statutoryDiscount
		revenue = taxable ? divide(total * SCALE, SCALE + taxRate) : total
		outputVat = total - revenue
	}
	if (revenue < 0n || total < 0n) return fail("The statutory discount exceeds the eligible price.")
	// A regular promotional discount is an alternative, never an additional deduction.
	if (
		benefit.vatTreatment !== "exempt" &&
		ordinaryDiscount > 0n &&
		parseInvoiceMoneyCents(ordinary.netAmount)! <= total
	)
		return ordinary
	const sourceDiscount = original.vatInclusive ? sourceGross - total : sourceGross - revenue
	const netDiscount = originalBase - revenue
	const vatable =
		effectiveType === "vatable"
			? benefit.vatTreatment === "preserve_original_vat"
				? originalBase
				: revenue
			: 0n
	const exempt = ["vat_exempt", "out_of_scope", "non_vat"].includes(effectiveType) ? revenue : 0n
	const zeroRated = effectiveType === "zero_rated" ? revenue : 0n
	const evidence: InvoiceCalculatedBenefit = {
		discountRate: selectedPromotion ? null : String(Number(benefit.rate)),
		discountSource: selectedPromotion ? "regular_promotion" : "statutory",
		statutoryDiscountRate: String(Number(benefit.rate)),
		discountBase: invoiceMoney(discountBasis),
		discountAmount: invoiceMoney(statutoryDiscount),
		vatExemptionRate:
			benefit.vatTreatment === "exempt" && taxable ? String(Number(line.taxRate)) : "0",
		vatExemptionAmount: invoiceMoney(exemption),
		discountBasis: benefit.discountBasis,
		vatTreatment: benefit.vatTreatment,
		eligibleGrossAmount: invoiceMoney(eligible),
		originalTaxType: originalType,
		originalTaxRate: taxable ? String(Number(line.taxRate)) : "0",
		originalVatInclusive: original.vatInclusive,
		originalDiscountAmount: invoiceMoney(ordinaryDiscount),
		totalSalesVatInclusive: invoiceMoney(grossInclusive),
		lessVat: invoiceMoney(originalVat),
		amountNetOfVat: invoiceMoney(originalBase),
		discountBaseNetOfVat: invoiceMoney(netDiscount),
		outputVat: invoiceMoney(outputVat),
		netAmount: invoiceMoney(total),
		revenueAmount: invoiceMoney(revenue),
		vatableSales: invoiceMoney(vatable),
		vatExemptSales: invoiceMoney(exempt),
		vatZeroRatedSales: invoiceMoney(zeroRated),
		sourceDiscountAmount: invoiceMoney(sourceDiscount),
		sourceNetAmount: invoiceMoney(original.vatInclusive ? total : revenue),
	}
	return {
		...undiscounted,
		lineDiscount: invoiceMoney(sourceDiscount),
		discountBase: invoiceMoney(netDiscount),
		scPwdDiscount: invoiceMoney(statutoryDiscount),
		vatableSales: invoiceMoney(vatable),
		vatExemptSales: invoiceMoney(exempt),
		vatZeroRatedSales: invoiceMoney(zeroRated),
		nonVatSales: invoiceMoney(effectiveType === "non_vat" ? revenue : 0n),
		exemptSales: invoiceMoney(
			["vat_exempt", "out_of_scope"].includes(effectiveType) ? revenue : 0n
		),
		vatAmount: invoiceMoney(outputVat),
		netAmount: invoiceMoney(total),
		amountDue: invoiceMoney(revenue),
		additionalVat: invoiceMoney(outputVat),
		totalAmountDue: invoiceMoney(total),
		lines: [
			{
				...original,
				discountAmount: invoiceMoney(sourceDiscount),
				discountBase: invoiceMoney(netDiscount),
				statutoryDiscount: invoiceMoney(statutoryDiscount),
				revenueAmount: invoiceMoney(revenue),
				vatAmount: invoiceMoney(outputVat),
				netAmount: evidence.sourceNetAmount,
				totalAmount: invoiceMoney(total),
				taxType: effectiveType,
				benefit: evidence,
			},
		],
	}
}

export type RecordedInvoiceSummaryInput = Omit<
	InvoiceCalculationInput,
	"historicalRecord" | "statutoryDiscountEligible"
> & {
	netAmount: string | number
	statutoryDiscountAmount?: string | number | null
	statutoryDiscountVerified?: boolean
	statutoryDiscountBreakdown?:
		readonly (Partial<InvoiceCalculatedBenefit> & { lineNo: number })[] | null
}
export type RecordedInvoiceSummary = Partial<{
	calculationComplete: boolean
	totalSalesVatInclusive: number
	lessVat: number
	amountNetOfVat: number
	discountBase: number
	statutoryDiscountAmount: number
}>

/** Derive display rows from recorded line VAT, without repricing or changing a saved invoice. */
export function calculateRecordedInvoiceSummary(
	input: RecordedInvoiceSummaryInput
): RecordedInvoiceSummary {
	const snapshot = calculateInvoiceAmounts({ ...input, historicalRecord: true })
	const expected = parseInvoiceMoneyCents(input.netAmount)
	if (
		!snapshot.isComplete ||
		expected === null ||
		parseInvoiceMoneyCents(snapshot.netAmount) !== expected
	)
		return {}
	const proof = input.statutoryDiscountBreakdown ?? []
	if (proof.some(row => row.vatTreatment !== undefined || row.totalSalesVatInclusive !== undefined))
		return recordedPolicySummary(input, snapshot, proof)
	const statutory = parseInvoiceMoneyCents(input.statutoryDiscountAmount ?? "0")
	if (statutory === null) return {}
	let exemptVatReduction = 0n
	if (statutory > 0n) {
		const faceDiscount = parseInvoiceMoneyCents(snapshot.lineDiscount)!
		if (
			!input.statutoryDiscountVerified ||
			faceDiscount < statutory ||
			parseInvoiceMoneyCents(snapshot.vatAmount)! > 0n
		)
			return {}
		exemptVatReduction = faceDiscount - statutory
		const originalBase = parseInvoiceMoneyCents(snapshot.amountNetOfVat)! - exemptVatReduction
		const roundingDifference = statutory * 5n - originalBase
		// Each individually rounded 20% line may differ by up to half a cent.
		if (
			originalBase < 0n ||
			(roundingDifference < 0n ? -roundingDifference : roundingDifference) >
				BigInt(input.lines.length) * 3n
		)
			return {}
	}
	const netBase = parseInvoiceMoneyCents(snapshot.amountNetOfVat)! - exemptVatReduction
	const discountBase = parseInvoiceMoneyCents(snapshot.discountBase)! - exemptVatReduction
	if (netBase < 0n || discountBase < 0n) return {}
	return {
		calculationComplete: true,
		totalSalesVatInclusive: Number(snapshot.totalSalesVatInclusive),
		lessVat: Number(invoiceMoney(parseInvoiceMoneyCents(snapshot.lessVat)! + exemptVatReduction)),
		amountNetOfVat: Number(invoiceMoney(netBase)),
		discountBase: Number(invoiceMoney(discountBase)),
		statutoryDiscountAmount: Number(invoiceMoney(statutory)),
	}
}

function recordedPolicySummary(
	input: RecordedInvoiceSummaryInput,
	snapshot: InvoiceAmountCalculation,
	proof: readonly (Partial<InvoiceCalculatedBenefit> & { lineNo: number })[]
): RecordedInvoiceSummary {
	const byLine = new Map<number, Partial<InvoiceCalculatedBenefit> & { lineNo: number }>()
	for (const row of proof) {
		if (
			!Number.isInteger(row.lineNo) ||
			row.lineNo < 1 ||
			row.lineNo > input.lines.length ||
			byLine.has(row.lineNo)
		)
			return {}
		byLine.set(row.lineNo, row)
	}
	let gross = 0n,
		vat = 0n,
		base = 0n,
		discount = 0n,
		statutory = 0n
	for (const [index, saved] of input.lines.entries()) {
		const evidence = byLine.get(index + 1)
		let calculated = snapshot.lines[index]!
		if (evidence) {
			if (
				!evidence.originalTaxType ||
				evidence.originalTaxRate === undefined ||
				typeof evidence.originalVatInclusive !== "boolean" ||
				evidence.originalVatInclusive !==
					(input.sellerIsNonVat ? false : saved.vatInclusive !== false) ||
				(evidence.discountSource !== undefined &&
					!["statutory", "regular_promotion"].includes(evidence.discountSource)) ||
				(evidence.discountSource === "regular_promotion"
					? evidence.discountRate !== null ||
						!evidence.statutoryDiscountRate ||
						evidence.vatTreatment !== "exempt"
					: !evidence.discountRate) ||
				!evidence.vatTreatment ||
				!evidence.discountBasis ||
				!evidence.eligibleGrossAmount
			)
				return {}
			const restored = calculateInvoiceAmounts({
				lines: [
					{
						...saved,
						taxType: evidence.originalTaxType,
						taxRate: evidence.originalTaxRate,
						vatInclusive: evidence.originalVatInclusive,
						discountAmount: evidence.originalDiscountAmount ?? "0",
						statutoryBenefit: {
							rate: (evidence.discountSource === "regular_promotion"
								? evidence.statutoryDiscountRate
								: evidence.discountRate)!,
							vatTreatment: evidence.vatTreatment,
							discountBasis: evidence.discountBasis,
							eligibleGrossAmount: evidence.eligibleGrossAmount,
							...(evidence.discountSource === "regular_promotion"
								? {}
								: { recordedDiscountSelection: "statutory" as const }),
						},
					},
				],
				sellerIsNonVat: input.sellerIsNonVat,
			})
			const restoredLine = restored.lines[0]
			const checked = restoredLine?.benefit
			if (
				!restored.isComplete ||
				!checked ||
				!restoredLine ||
				restoredLine.taxType !== saved.taxType ||
				parseInvoiceMoneyCents(checked.sourceDiscountAmount) !==
					parseInvoiceMoneyCents(saved.discountAmount ?? "0") ||
				parseInvoiceMoneyCents(checked.outputVat) !==
					parseInvoiceMoneyCents(saved.recordedVatAmount) ||
				parseInvoiceMoneyCents(checked.sourceNetAmount) !==
					parseInvoiceMoneyCents(calculated.netAmount)
			)
				return {}
			for (const key of [
				"discountBase",
				"discountAmount",
				"vatExemptionAmount",
				"totalSalesVatInclusive",
				"lessVat",
				"amountNetOfVat",
				"discountBaseNetOfVat",
				"outputVat",
				"netAmount",
				"revenueAmount",
				"vatableSales",
				"vatExemptSales",
				"vatZeroRatedSales",
				"sourceDiscountAmount",
				"sourceNetAmount",
			] as const) {
				if (parseInvoiceMoneyCents(evidence[key]) !== parseInvoiceMoneyCents(checked[key]))
					return {}
			}
			if (evidence.vatExemptionRate !== checked.vatExemptionRate) return {}
			if (
				(evidence.discountSource ?? "statutory") !== checked.discountSource ||
				(evidence.discountRate === null
					? checked.discountRate !== null
					: decimal(evidence.discountRate, 6) !== decimal(checked.discountRate, 6)) ||
				(evidence.statutoryDiscountRate !== undefined &&
					decimal(evidence.statutoryDiscountRate, 6) !== decimal(checked.statutoryDiscountRate, 6))
			)
				return {}
			calculated = restoredLine
			statutory += parseInvoiceMoneyCents(checked.discountAmount)!
		}
		gross += parseInvoiceMoneyCents(calculated.grossSalesVatInclusive)!
		vat += parseInvoiceMoneyCents(calculated.vatBeforeDiscount)!
		base += parseInvoiceMoneyCents(calculated.amountNetOfVat)!
		discount += parseInvoiceMoneyCents(calculated.discountBase)!
	}
	const savedStatutory = parseInvoiceMoneyCents(input.statutoryDiscountAmount ?? "0")
	if (savedStatutory !== statutory) return {}
	return {
		calculationComplete: true,
		totalSalesVatInclusive: Number(invoiceMoney(gross)),
		lessVat: Number(invoiceMoney(vat)),
		amountNetOfVat: Number(invoiceMoney(base)),
		discountBase: Number(invoiceMoney(discount)),
		statutoryDiscountAmount: Number(invoiceMoney(statutory)),
	}
}
