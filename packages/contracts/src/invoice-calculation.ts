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
	}
}
export type InvoiceCalculatedLine = ReturnType<typeof emptyLine>

/** Decimal inputs, integer-cent calculations, and one rounding decision per line. */
export function calculateInvoiceAmounts(input: InvoiceCalculationInput) {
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

export type RecordedInvoiceSummaryInput = Omit<
	InvoiceCalculationInput,
	"historicalRecord" | "statutoryDiscountEligible"
> & {
	netAmount: string | number
	statutoryDiscountAmount?: string | number | null
	statutoryDiscountVerified?: boolean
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
