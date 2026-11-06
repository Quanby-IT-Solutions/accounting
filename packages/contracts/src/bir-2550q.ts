/** Shared by the return editor, PDF, API validation and linked payment preparation. */
export type VatPurchaseReview = {
	sourceId: number
	fingerprint: string
	reference: string
	taxableBase: string
	noInputBase: string
	recordedVat: string
	category: "pending" | "domestic" | "import" | "nonresident" | "other"
	inputUse: "pending" | "taxable" | "exempt" | "common" | "noncreditable"
	evidence: string
}

type Data = Record<string, unknown>
function record(value: unknown): Data {
	return value && typeof value === "object" && !Array.isArray(value) ? (value as Data) : {}
}
function rows(data: Data, key: string): Data[] {
	return Array.isArray(data[key]) ? (data[key] as unknown[]).map(record) : []
}
function cents(value: unknown): bigint {
	const raw = String(value ?? "")
		.replaceAll(",", "")
		.trim()
	if (!/^-?\d+(?:\.\d{1,2})?$/.test(raw)) return 0n
	const [whole = "0", fraction = ""] = raw.replace(/^-/, "").split(".")
	return (raw.startsWith("-") ? -1n : 1n) * (BigInt(whole) * 100n + BigInt(fraction.padEnd(2, "0")))
}
function money(value: bigint) {
	const magnitude = value < 0n ? -value : value
	return `${value < 0n ? "-" : ""}${magnitude / 100n}.${String(magnitude % 100n).padStart(2, "0")}`
}
function total(data: Data, keys: string[]) {
	return keys.reduce((sum, key) => sum + cents(data[key]), 0n)
}
function rowTotal(data: Data, key: string, field: string) {
	return rows(data, key).reduce((sum, row) => sum + cents(row[field]), 0n)
}
function divide(numerator: bigint, denominator: bigint) {
	if (denominator <= 0n) return 0n
	const sign = numerator < 0n ? -1n : 1n
	return sign * ((sign * numerator + denominator / 2n) / denominator)
}

export const VAT_PURCHASE_FIELDS = [
	"domesticPurchases",
	"domesticPurchasesInputTax",
	"nonResidentServices",
	"nonResidentServicesInputTax",
	"importations",
	"importationsInputTax",
	"otherCurrentPurchases",
	"otherCurrentInputTax",
	"domesticPurchasesNoInputTax",
	"vatExemptImportations",
	"exemptDirectInputTax",
	"commonInputTax",
] as const

/** Review decisions survive refresh only when the underlying source is unchanged. */
export function mergeVatPurchaseReviews(
	sources: VatPurchaseReview[],
	previous: unknown
): VatPurchaseReview[] {
	const oldRows = Array.isArray(previous) ? previous.map(record) : []
	return sources.map(source => {
		const old = oldRows.find(
			row => row.sourceId === source.sourceId && row.fingerprint === source.fingerprint
		)
		return old
			? {
					...source,
					category: old.category as VatPurchaseReview["category"],
					inputUse: old.inputUse as VatPurchaseReview["inputUse"],
					evidence: String(old.evidence ?? ""),
				}
			: source
	})
}

/** Amounts always come from server-owned source snapshots, never the review choices. */
export function vatPurchaseAmounts(reviews: VatPurchaseReview[]) {
	const amounts = Object.fromEntries(VAT_PURCHASE_FIELDS.map(key => [key, 0n])) as Record<
		(typeof VAT_PURCHASE_FIELDS)[number],
		bigint
	>
	for (const row of reviews) {
		if (row.category === "pending" || row.inputUse === "pending") continue
		const base = cents(row.taxableBase),
			noInput = cents(row.noInputBase),
			vat = cents(row.recordedVat)
		const eligible = row.inputUse !== "noncreditable"
		if (row.category === "domestic") {
			amounts.domesticPurchases += eligible ? base : 0n
			amounts.domesticPurchasesInputTax += eligible ? vat : 0n
			amounts.domesticPurchasesNoInputTax += noInput + (eligible ? 0n : base + vat)
		} else if (row.category === "import") {
			amounts.importations += base
			amounts.importationsInputTax += eligible ? vat : 0n
			amounts.vatExemptImportations += noInput
		} else if (row.category === "nonresident") {
			amounts.nonResidentServices += base + noInput
			amounts.nonResidentServicesInputTax += eligible ? vat : 0n
		} else if (row.category === "other") {
			amounts.otherCurrentPurchases += base + noInput
			amounts.otherCurrentInputTax += eligible ? vat : 0n
		}
		if (row.inputUse === "exempt") amounts.exemptDirectInputTax += vat
		if (row.inputUse === "common") amounts.commonInputTax += vat
	}
	return Object.fromEntries(
		Object.entries(amounts).map(([key, value]) => [key, money(value)])
	) as Record<(typeof VAT_PURCHASE_FIELDS)[number], string>
}

/** Main-form capital amounts are derived from the schedule for every consumer. */
export function normalizeVatReturn<T extends object>(input: T): T {
	const data = record(input)
	const capital = rows(data, "capitalGoodRows").map<Data>(row => {
		const life = Number(row.remainingLife),
			months = Number(row.monthsInUse)
		const supported =
			Number.isInteger(life) &&
			life > 0 &&
			Number.isInteger(months) &&
			months > 0 &&
			months <= Math.min(3, life)
		const allowable = supported
			? divide(cents(row.previousInputTaxBalance) * BigInt(months), BigInt(life))
			: cents(row.allowableInputTax)
		return {
			...row,
			allowableInputTax: money(allowable),
			nextPeriodBalance: money(cents(row.previousInputTaxBalance) - allowable),
		}
	})
	const previous = capital.reduce((sum, row) => sum + cents(row.previousInputTaxBalance), 0n)
	const next = capital.reduce((sum, row) => sum + cents(row.nextPeriodBalance), 0n)
	// Keep unsupported legacy balances visible until their schedule is supplied.
	const hasSchedule = capital.some(row => row.date || cents(row.previousInputTaxBalance) !== 0n)
	return {
		...input,
		...(data.vatReviewVersion === 1
			? vatPurchaseAmounts(rows(data, "purchaseReviewRows") as VatPurchaseReview[])
			: {}),
		capitalGoodRows: capital,
		inputTaxDeferredPrevious: money(hasSchedule ? previous : cents(data.inputTaxDeferredPrevious)),
		capitalGoodsDeferredCurrent: money(
			hasSchedule ? next : cents(data.capitalGoodsDeferredCurrent)
		),
	} as T
}

export function calculateVatReturn(input: object) {
	const data = record(normalizeVatReturn(input))
	const totalSales = total(data, ["vatableSales", "zeroRatedSales", "exemptSales"])
	const totalOutputTax = cents(data.vatableOutputTax)
	const adjustedOutputTax =
		totalOutputTax - cents(data.outputVatUncollected) + cents(data.outputVatRecovered)
	const previousInputTax = total(data, [
		"inputTaxCarriedOver",
		"inputTaxDeferredPrevious",
		"transitionalInputTax",
		"presumptiveInputTax",
		"otherPreviousInputTax",
	])
	const currentPurchases = total(data, [
		"domesticPurchases",
		"nonResidentServices",
		"importations",
		"otherCurrentPurchases",
		"domesticPurchasesNoInputTax",
		"vatExemptImportations",
	])
	const currentInputTax = total(data, [
		"domesticPurchasesInputTax",
		"nonResidentServicesInputTax",
		"importationsInputTax",
		"otherCurrentInputTax",
	])
	const availableInputTax = previousInputTax + currentInputTax
	const ratableExemptInputTax = divide(
		cents(data.exemptSalesForAllocation) * cents(data.commonInputTax),
		cents(data.totalSalesForAllocation)
	)
	const exemptInputTax = cents(data.exemptDirectInputTax) + ratableExemptInputTax
	const inputTaxDeductions =
		total(data, [
			"capitalGoodsDeferredCurrent",
			"vatRefundClaimed",
			"inputVatUnpaidPayables",
			"otherInputDeduction",
		]) + exemptInputTax
	// April 2024 printed Item 59 says 57 + 58. Nonzero Item 58 is blocked
	// at review/export until its contradictory restoration treatment is resolved.
	const adjustedInputTaxDeductions = inputTaxDeductions + cents(data.settledUnpaidInputVat)
	const allowableInputTax = availableInputTax - adjustedInputTaxDeductions
	const netVatPayable = adjustedOutputTax - allowableInputTax
	const creditableVatWithheld = rowTotal(data, "withholdingRows", "taxWithheld")
	const advanceVatPayments = rowTotal(data, "advanceVatRows", "amountPaid")
	const totalTaxCredits =
		creditableVatWithheld +
		advanceVatPayments +
		total(data, ["vatPaidPreviously", "otherCreditsAmount"])
	const taxStillPayable = netVatPayable - totalTaxCredits
	const totalPenalties = total(data, ["surcharge", "interest", "compromise"])
	const totalAmountPayable = taxStillPayable + totalPenalties
	const scheduleOnePreviousBalance = cents(data.inputTaxDeferredPrevious)
	const scheduleOneNextBalance = cents(data.capitalGoodsDeferredCurrent)
	const result = {
		totalSales,
		totalOutputTax,
		adjustedOutputTax,
		previousInputTax,
		currentPurchases,
		currentInputTax,
		availableInputTax,
		ratableExemptInputTax,
		exemptInputTax,
		inputTaxDeductions,
		adjustedInputTaxDeductions,
		allowableInputTax,
		netVatPayable,
		creditableVatWithheld,
		advanceVatPayments,
		totalTaxCredits,
		taxStillPayable,
		totalPenalties,
		totalAmountPayable,
		scheduleOnePreviousBalance,
		scheduleOneNextBalance,
	}
	return Object.fromEntries(
		Object.entries(result).map(([key, value]) => [key, Number(value) / 100])
	) as Record<keyof typeof result, number>
}

/** Drafts can retain unresolved facts; review/export requires explicit confirmation. */
export function vatReturnIssues(input: object, ready = false): Record<string, string> {
	const data = record(input),
		issues: Record<string, string> = {}
	const amount = (key: string) => cents(data[key])
	const computed = calculateVatReturn(data)
	if (amount("exemptSalesForAllocation") > amount("totalSalesForAllocation"))
		issues.exemptSalesForAllocation = "Exempt sales cannot exceed total sales."
	if (amount("commonInputTax") > 0n && amount("totalSalesForAllocation") <= 0n)
		issues.commonInputTax =
			"Common input VAT needs a supported allocation basis when there are no sales."
	if (
		amount("exemptDirectInputTax") + amount("commonInputTax") >
		BigInt(Math.round(computed.availableInputTax * 100))
	)
		issues.commonInputTax = "Direct-exempt and common input VAT cannot exceed available input VAT."
	if (amount("vatPaidPreviously") > 0n && data.amendedReturn !== "yes")
		issues.vatPaidPreviously = "Previous payment requires an amended return."
	for (const [key, description] of [
		["otherCreditsAmount", "otherCreditsDescription"],
		["otherPreviousInputTax", "otherPreviousInputDescription"],
		["otherCurrentPurchases", "otherCurrentDescription"],
		["otherInputDeduction", "otherInputDeductionDescription"],
	]) {
		if (amount(key!) !== 0n && !String(data[description!] ?? "").trim())
			issues[description!] = "Describe this adjustment or other amount."
	}
	rows(data, "capitalGoodRows").forEach((row, index) => {
		if (!Object.values(row).some(value => value && value !== "0.00" && value !== "0")) return
		const key = `capitalGoodRows[${index}]`
		const date = String(row.date),
			parsedDate = new Date(`${date}T00:00:00.000Z`)
		if (
			!/^\d{4}-\d{2}-\d{2}$/.test(date) ||
			!Number.isFinite(parsedDate.getTime()) ||
			parsedDate.toISOString().slice(0, 10) !== date ||
			date >= "2022-01-01"
		)
			issues[`${key}.date`] =
				"Deferred amortization is only supported for capital goods acquired before January 1, 2022."
		if (cents(row.allowableInputTax) > cents(row.previousInputTaxBalance))
			issues[`${key}.allowableInputTax`] = "Allowable input VAT cannot exceed the previous balance."
		if (ready && (!row.description || !["D", "I"].includes(String(row.sourceCode))))
			issues[key] = "Complete the capital-good description and domestic/import source."
		if (ready && (!Number.isInteger(Number(row.remainingLife)) || Number(row.remainingLife) < 1))
			issues[`${key}.remainingLife`] = "Enter the supported remaining life in months."
		if (
			ready &&
			(!Number.isInteger(Number(row.monthsInUse)) ||
				Number(row.monthsInUse) < 1 ||
				Number(row.monthsInUse) > Math.min(3, Number(row.remainingLife)))
		)
			issues[`${key}.monthsInUse`] =
				"Enter the months in use this quarter (1 to 3, within the remaining life)."
	})
	if (data.vatReviewVersion === 1) {
		rows(data, "purchaseReviewRows").forEach((row, index) => {
			const key = `purchaseReviewRows[${index}]`
			if (!["pending", "domestic", "import", "nonresident", "other"].includes(String(row.category)))
				issues[key] = "Select a valid purchase category."
			if (
				!["pending", "taxable", "exempt", "common", "noncreditable"].includes(String(row.inputUse))
			)
				issues[key] = "Select a valid input VAT use."
			if (
				ready &&
				(row.category === "pending" ||
					row.inputUse === "pending" ||
					!String(row.evidence ?? "").trim())
			)
				issues[key] = "Classify this purchase and record its supporting invoice/tax evidence."
		})
	}
	if (ready) {
		if (
			!rows(data, "capitalGoodRows").some(row => cents(row.previousInputTaxBalance) !== 0n) &&
			(amount("inputTaxDeferredPrevious") !== 0n || amount("capitalGoodsDeferredCurrent") !== 0n)
		)
			issues.capitalGoodRows = "Complete Schedule 1 to support the deferred capital input balances."
		if (amount("settledUnpaidInputVat") !== 0n)
			issues.settledUnpaidInputVat =
				"Item 58 requires clarification of the BIR formula. This return cannot be finalized or exported with that adjustment."
		if (data.adjustmentsReviewed !== true)
			issues.adjustmentsReviewed =
				"Confirm prior balances, credits, adjustments and supporting records, including zero amounts."
		if (data.nilReturn === true && data.nilReturnConfirmed !== true)
			issues.nilReturnConfirmed = "Confirm that the period has no unposted or missing transactions."
		if (data.vatReviewVersion !== 1 && data.sourceReportLinked === true)
			issues.purchaseReviewRows =
				"Refresh this return to review its source purchase classifications."
	}
	return issues
}
