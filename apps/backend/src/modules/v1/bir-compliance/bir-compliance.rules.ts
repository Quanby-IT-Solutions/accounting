export type BirJournalKind =
	"sales_book" | "cash_receipts" | "purchases_book" | "cash_disbursements"

export type BirJournalCounts = Record<BirJournalKind, number>

export type BirBookSnapshot = {
	journalKind: BirJournalKind
	taxTreatment: "vatable" | "tax_exempt" | "zero_rated"
	grossAmount: string | number
	vatRate: string | number
	/** Frozen, cent-rounded source amounts; required for mixed tax treatments. */
	taxComponents?: BirTaxComponents
	/** Module that posted the book row, when the row came from an application document. */
	sourceModule?: string | null
	/** Invoice number used to recognise a collection or disbursement of a booked invoice. */
	invoiceNo?: string | null
}

const EMPTY_JOURNAL_COUNTS = (): BirJournalCounts => ({
	sales_book: 0,
	cash_receipts: 0,
	purchases_book: 0,
	cash_disbursements: 0,
})

const INVOICE_SETTLEMENT_MODULES = new Set([
	"payments",
	"refund-transactions",
	"accounts-payable",
	"accounts-payable-reversal",
])

function invoiceKey(row: BirBookSnapshot) {
	return (row.invoiceNo ?? "").trim().toUpperCase()
}

/**
 * Sales and purchases books recognise VAT. Cash receipts and cash disbursements
 * are included only when they are not the collection or payment of an invoice
 * already on those books, so a receipt is not counted as a second sale.
 */
export function rowFeeds2550QVat(
	row: BirBookSnapshot,
	salesInvoices: ReadonlySet<string>,
	purchaseInvoices: ReadonlySet<string>
) {
	if (row.journalKind === "sales_book" || row.journalKind === "purchases_book") return true
	if (row.journalKind !== "cash_receipts" && row.journalKind !== "cash_disbursements") return false
	if (row.sourceModule && INVOICE_SETTLEMENT_MODULES.has(row.sourceModule)) return false
	const key = invoiceKey(row)
	if (row.journalKind === "cash_receipts" && key && salesInvoices.has(key)) return false
	if (row.journalKind === "cash_disbursements" && key && purchaseInvoices.has(key)) return false
	return true
}

export type BirTaxComponents = {
	vatableNet: string
	exempt: string
	zeroRated: string
	vat: string
	percentageTaxable: string
}

const MAX_MONEY_CENTS = 99_999_999_999_999n

export function decimalUnits(value: string | number, scale: number, label = "Amount") {
	const raw = String(value).trim()
	if (!new RegExp(`^-?\\d+(?:\\.\\d{1,${scale}})?$`).test(raw))
		throw new Error(`${label} must be a valid decimal with at most ${scale} decimal places.`)
	const negative = raw.startsWith("-")
	const [whole = "0", fraction = ""] = raw.replace(/^-/, "").split(".")
	const units = BigInt(whole) * 10n ** BigInt(scale) + BigInt(fraction.padEnd(scale, "0"))
	if (scale === 2 && units > MAX_MONEY_CENTS)
		throw new Error(`${label} exceeds the supported monetary limit.`)
	return negative ? -units : units
}

export function cents(value: string | number, label = "Amount") {
	return decimalUnits(value, 2, label)
}

export function centsMoney(value: bigint) {
	const magnitude = value < 0n ? -value : value
	if (magnitude > MAX_MONEY_CENTS)
		throw new Error("Computed amount exceeds the supported monetary limit.")
	return `${value < 0n ? "-" : ""}${magnitude / 100n}.${String(magnitude % 100n).padStart(2, "0")}`
}

export function roundDivide(numerator: bigint, denominator: bigint) {
	if (denominator <= 0n) throw new Error("The calculation divisor must be positive.")
	const magnitude = numerator < 0n ? -numerator : numerator
	const rounded = (magnitude + denominator / 2n) / denominator
	return numerator < 0n ? -rounded : rounded
}

export function isBirDate(value: string) {
	return (
		/^\d{4}-\d{2}-\d{2}$/.test(value) &&
		Number(value.slice(0, 4)) >= 1900 &&
		!Number.isNaN(Date.parse(`${value}T00:00:00Z`)) &&
		new Date(`${value}T00:00:00Z`).toISOString().slice(0, 10) === value
	)
}

export function assertBirPeriod(start: string, end: string, completeQuarter = false) {
	if (!isBirDate(start) || !isBirDate(end))
		throw new Error("Enter valid calendar dates for the return period.")
	if (start > end) throw new Error("Period start must not be after period end.")
	if (completeQuarter) {
		const date = new Date(`${start}T00:00:00Z`)
		const month = date.getUTCMonth()
		const expectedEnd = new Date(Date.UTC(date.getUTCFullYear(), month + 3, 0))
			.toISOString()
			.slice(0, 10)
		if (!start.endsWith("-01") || month % 3 !== 0 || end !== expectedEnd)
			throw new Error(
				"Automatic BIR returns require one complete calendar quarter. Prepare fiscal or short-period returns manually."
			)
	}
}

export function manilaPeriodStart(value: string) {
	return new Date(`${value}T00:00:00+08:00`)
}
export function manilaPeriodEnd(value: string) {
	return new Date(`${value}T23:59:59.999+08:00`)
}

export function section116Rate(periodStart: string, periodEnd: string) {
	assertBirPeriod(periodStart, periodEnd, true)
	return periodStart >= "2020-07-01" && periodEnd <= "2023-06-30" ? "0.0100" : "0.0300"
}

export type BirRecordStatus =
	"draft" | "generated" | "reviewed" | "finalized" | "submitted" | "voided"

export type BusinessTaxRegime = "unconfigured" | "vat" | "non_vat"
export type AutomatedBirReturnType = "2550Q" | "2551Q"
export type StatutorySalesStatus = "posted" | "paid" | "partially_paid" | "voided" | "refunded"

export function isEligibleStatutorySalesStatus(status: string | null | undefined) {
	return new Set<StatutorySalesStatus>([
		"posted",
		"paid",
		"partially_paid",
		"voided",
		"refunded",
	]).has(status as StatutorySalesStatus)
}

export function automatedBirReturnEligibility(
	regime: BusinessTaxRegime,
	reportType: AutomatedBirReturnType
) {
	if (regime === "unconfigured") {
		return {
			eligible: false,
			reason:
				"Set Business Tax Registration to VAT registered or Non-VAT in Company Profile before generating BIR returns.",
		}
	}
	const expectedRegime = reportType === "2550Q" ? "vat" : "non_vat"
	return {
		eligible: regime === expectedRegime,
		reason:
			regime === expectedRegime
				? null
				: reportType === "2550Q"
					? "Form 2550Q is available only to companies configured as VAT registered."
					: "Form 2551Q is available only to companies configured as Non-VAT.",
	}
}

export function hasBir0605PaymentMapping(mapping: {
	taxTypeCode: string | null | undefined
	atc: string | null | undefined
}) {
	return Boolean(mapping.taxTypeCode?.trim() && mapping.atc?.trim())
}

const STATUS_TRANSITIONS: Record<BirRecordStatus, readonly BirRecordStatus[]> = {
	draft: ["generated", "voided"],
	generated: ["reviewed", "voided"],
	reviewed: ["finalized", "voided"],
	finalized: ["submitted", "voided"],
	submitted: ["voided"],
	voided: [],
}

export function canTransitionBirStatus(from: BirRecordStatus, to: BirRecordStatus) {
	return from === to || STATUS_TRANSITIONS[from].includes(to)
}

function projectSigned(row: BirBookSnapshot) {
	const gross = cents(row.grossAmount, "Source-book gross amount")
	const rate = decimalUnits(row.vatRate, 6, "Source-book VAT rate")
	if (rate < 0n || rate > 1_000_000n)
		throw new Error("Source-book VAT rate must be between 0 and 1.")
	const vatable = row.taxTreatment === "vatable"
	const net = vatable ? roundDivide(gross * 1_000_000n, 1_000_000n + rate) : gross
	return { gross, net, vat: vatable ? gross - net : 0n }
}

export function compute2550QSummary(rows: BirBookSnapshot[]) {
	let vatableSales = 0n
	let exemptSales = 0n
	let zeroRatedSales = 0n
	let outputVat = 0n
	let vatablePurchases = 0n
	let exemptPurchases = 0n
	let zeroRatedPurchases = 0n
	let inputVat = 0n
	const includedJournalCounts = EMPTY_JOURNAL_COUNTS()
	const salesInvoices = new Set(
		rows.flatMap(row =>
			row.journalKind === "sales_book" && invoiceKey(row) ? [invoiceKey(row)] : []
		)
	)
	const purchaseInvoices = new Set(
		rows.flatMap(row =>
			row.journalKind === "purchases_book" && invoiceKey(row) ? [invoiceKey(row)] : []
		)
	)

	for (const row of rows) {
		if (!rowFeeds2550QVat(row, salesInvoices, purchaseInvoices)) continue
		includedJournalCounts[row.journalKind] += 1
		const isSale = row.journalKind === "sales_book" || row.journalKind === "cash_receipts"
		let components = row.taxComponents
		// A book row can already say zero-rated. The purchase splitter cannot,
		// and leaves that amount in the exempt bucket with zero-rated hard-coded
		// to 0. Honor the book label when the row has no input VAT.
		if (
			components &&
			!isSale &&
			row.taxTreatment === "zero_rated" &&
			cents(components.vat) === 0n &&
			cents(components.zeroRated) === 0n
		) {
			components = { ...components, zeroRated: components.exempt, exempt: "0.00" }
		}
		if (components) {
			const base = cents(components.vatableNet)
			const exempt = cents(components.exempt)
			const zero = cents(components.zeroRated)
			const vat = cents(components.vat)
			if (base + exempt + zero + vat !== cents(row.grossAmount))
				throw new Error("Source tax breakdown does not reconcile to its posted gross amount.")
			if (isSale) {
				vatableSales += base
				exemptSales += exempt
				zeroRatedSales += zero
				outputVat += vat
			} else {
				vatablePurchases += base
				exemptPurchases += exempt
				zeroRatedPurchases += zero
				inputVat += vat
			}
			continue
		}
		const projected = projectSigned(row)
		if (row.taxTreatment === "vatable") {
			if (isSale) {
				vatableSales += projected.net
				outputVat += projected.vat
			} else {
				vatablePurchases += projected.net
				inputVat += projected.vat
			}
		} else if (row.taxTreatment === "tax_exempt") {
			if (isSale) exemptSales += projected.gross
			else exemptPurchases += projected.gross
		} else {
			if (isSale) zeroRatedSales += projected.gross
			else zeroRatedPurchases += projected.gross
		}
	}
	return {
		vatableSales: centsMoney(vatableSales),
		exemptSales: centsMoney(exemptSales),
		zeroRatedSales: centsMoney(zeroRatedSales),
		outputVat: centsMoney(outputVat),
		vatablePurchases: centsMoney(vatablePurchases),
		exemptPurchases: centsMoney(exemptPurchases),
		zeroRatedPurchases: centsMoney(zeroRatedPurchases),
		inputVat: centsMoney(inputVat),
		vatAdjustments: "0.00",
		vatPayable: centsMoney(outputVat - inputVat),
		includedJournalCounts,
	}
}

const JOURNAL_LABEL: Record<BirJournalKind, string> = {
	sales_book: "Sales Book",
	cash_receipts: "Cash Receipts",
	purchases_book: "Purchases Book",
	cash_disbursements: "Cash Disbursements",
}

export type Bir2550QFieldSource = {
	autoFilled: boolean
	source: string
}

function journalList(counts: BirJournalCounts, kinds: readonly BirJournalKind[]) {
	return kinds.filter(kind => counts[kind] > 0).map(kind => JOURNAL_LABEL[kind])
}

function prefilledSource(journals: string[], periodStart: string, periodEnd: string, extra = "") {
	const period = `${periodStart} to ${periodEnd}`
	const origin = journals.length
		? `Prefilled from ${journals.join(" and ")} for ${period}.`
		: `Prefilled as 0.00 because those journals have no contributing rows for ${period}.`
	return {
		autoFilled: true,
		source: `${origin} You can change this amount.${extra}`,
	}
}

function manualSource(reason: string): Bir2550QFieldSource {
	return { autoFilled: false, source: `Not auto-filled. ${reason}` }
}

export function describe2550QFieldSources(
	periodStart: string,
	periodEnd: string,
	summary: {
		includedJournalCounts?: Partial<BirJournalCounts>
		zeroRatedPurchases?: string
	}
): Record<string, Bir2550QFieldSource> {
	const legacy = summary.includedJournalCounts === undefined
	const counts: BirJournalCounts = {
		...EMPTY_JOURNAL_COUNTS(),
		...summary.includedJournalCounts,
	}
	const sales = legacy ? ["Sales Book"] : journalList(counts, ["sales_book", "cash_receipts"])
	const purchases = legacy
		? ["Purchases Book"]
		: journalList(counts, ["purchases_book", "cash_disbursements"])
	const salesSource = prefilledSource(sales, periodStart, periodEnd)
	const purchaseSource = prefilledSource(purchases, periodStart, periodEnd)
	const zeroRatedNote =
		summary.zeroRatedPurchases && summary.zeroRatedPurchases !== "0.00"
			? " Book rows labeled zero-rated are included here."
			: " Zero-rated purchases are not stored separately and are not auto-filled on their own."
	const noInputSource = prefilledSource(
		purchases,
		periodStart,
		periodEnd,
		` Purchases with no input VAT come from the purchases journals.${zeroRatedNote}`
	)
	return {
		vatableSales: salesSource,
		vatableOutputTax: salesSource,
		zeroRatedSales: salesSource,
		exemptSales: salesSource,
		exemptSalesForAllocation: salesSource,
		totalSalesForAllocation: salesSource,
		domesticPurchases: purchaseSource,
		domesticPurchasesInputTax: purchaseSource,
		domesticPurchasesNoInputTax: noInputSource,
		outputVatUncollected: manualSource(
			"Uncollected receivables are not derived from the journals."
		),
		outputVatRecovered: manualSource("Recovered receivables are not derived from the journals."),
		inputTaxCarriedOver: manualSource("Prior-period input VAT has no source on the journals."),
		inputTaxDeferredPrevious: manualSource(
			"Deferred input VAT from a previous quarter has no source on the journals."
		),
		transitionalInputTax: manualSource("Transitional input VAT has no journal source."),
		presumptiveInputTax: manualSource("Presumptive input VAT has no journal source."),
		otherPreviousInputTax: manualSource("Other previous input VAT has no journal source."),
		nonResidentServices: manualSource("Non-resident services have no journal source."),
		nonResidentServicesInputTax: manualSource("Non-resident services have no journal source."),
		importations: manualSource("Importations have no journal source."),
		importationsInputTax: manualSource("Importations have no journal source."),
		otherCurrentPurchases: manualSource("Other current purchases have no journal source."),
		otherCurrentInputTax: manualSource("Other current purchases have no journal source."),
		vatExemptImportations: manualSource("VAT-exempt importations have no journal source."),
		capitalGoodsDeferredCurrent: manualSource(
			"Capital goods and deferred input VAT have no journal source."
		),
		exemptDirectInputTax: manualSource(
			"Direct input VAT attributable to exempt sales has no journal source."
		),
		commonInputTax: manualSource("Common input VAT has no journal source."),
		vatRefundClaimed: manualSource("VAT refunds have no journal source."),
		inputVatUnpaidPayables: manualSource("Input VAT on unpaid payables has no journal source."),
		otherInputDeduction: manualSource("Other input deductions have no journal source."),
		settledUnpaidInputVat: manualSource("Settled unpaid input VAT has no journal source."),
	}
}

export function compute2551QSummary(rows: BirBookSnapshot[], configuredRate: string | number) {
	const rate = decimalUnits(configuredRate, 6, "Percentage tax rate")
	if (rate <= 0n || rate > 1_000_000n)
		throw new Error("Percentage tax rate must be greater than zero and no more than 1.")
	let grossTaxableSales = 0n
	for (const row of rows) {
		if (row.journalKind !== "sales_book") continue
		if (row.taxComponents) {
			if (cents(row.taxComponents.vat) !== 0n)
				throw new Error("A non-VAT percentage-tax return cannot include sales with output VAT.")
			grossTaxableSales += cents(row.taxComponents.percentageTaxable)
		} else if (row.taxTreatment === "vatable") {
			if (decimalUnits(row.vatRate, 6) !== 0n)
				throw new Error("A non-VAT percentage-tax return cannot include VAT-bearing book records.")
			grossTaxableSales += cents(row.grossAmount)
		}
	}
	if (grossTaxableSales < 0n)
		throw new Error(
			"Percentage-tax sales cannot be negative; review the quarter's source adjustments."
		)
	return {
		grossTaxableSales: centsMoney(grossTaxableSales),
		percentageTaxRate: `${rate / 10_000n}.${String(rate % 10_000n).padStart(4, "0")}`,
		percentageTaxDue: centsMoney(roundDivide(grossTaxableSales * rate, 1_000_000n)),
	}
}
