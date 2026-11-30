import { inBusinessPeriod, moneyFromCents, toCents } from "./business-date"
import {
	statutoryBookForClassification,
	type StatutoryAllocation,
	type StatutoryBreakdown,
	type StatutoryDiscountRow,
} from "./statutory-book"

const ACTIVE_STATUSES = new Set(["posted", "paid", "partially_paid", "refunded"])

export type SummaryInvoice = {
	transactionAt: Date | string | null
	invoiceNo: string | null
	receiptNo?: string | null
	status: string
	grossAmount?: string | null
	vatableAmount?: string | null
	vatExemptAmount?: string | null
	zeroRatedAmount?: string | null
	outputVatAmount?: string | null
	netAmount?: string | null
	discountAmount?: string | null
	scPwdDiscount?: string | null
	beneficiaryIdType?: string | null
	groupAllocations?: StatutoryAllocation[] | null
	breakdown?: StatutoryBreakdown[] | null
	salesDiscounts?: StatutoryDiscountRow[] | null
}

export type SummaryAdjustment = {
	kind: "return" | "refund"
	at: Date | string | null
	amount?: string | null
}

export type SalesSummaryFigures = {
	periodStart: string
	periodEnd: string
	beginningSiNo: string | null
	endingSiNo: string | null
	grossSales: string
	vatableSales: string
	outputVat: string
	vatExemptSales: string
	zeroRatedSales: string
	seniorCitizenDiscount: string
	pwdDiscount: string
	naacDiscount: string
	soloParentDiscount: string
	movDiscount: string
	returns: string
	voids: string
	refunds: string
	netSales: string
	accumulatedGrandTotal: string
	transactionCount: number
}

type DiscountBuckets = {
	senior_citizen: number
	pwd: number
	national_athlete_coach: number
	solo_parent: number
	mov: number
}

function asRows<T>(value: readonly T[] | null | undefined): T[] {
	return Array.isArray(value)
		? value.filter((row): row is T => row !== null && typeof row === "object")
		: []
}

function emptyBuckets(): DiscountBuckets {
	return { senior_citizen: 0, pwd: 0, national_athlete_coach: 0, solo_parent: 0, mov: 0 }
}

function addBucket(
	buckets: DiscountBuckets,
	classification: string | null | undefined,
	amount: number
) {
	const book = statutoryBookForClassification(classification)
	if (!book || amount === 0) return
	buckets[book] += amount
}

/** Same source order as the statutory books, summed for the sales summary. */
export function discountBuckets(invoice: SummaryInvoice): DiscountBuckets {
	const buckets = emptyBuckets()
	const mappedGroup = asRows(invoice.groupAllocations).filter(row =>
		statutoryBookForClassification(row.classification)
	)
	if (mappedGroup.length) {
		for (const row of mappedGroup) addBucket(buckets, row.classification, toCents(row.discount))
		return buckets
	}
	const mappedBreakdown = asRows(invoice.breakdown).filter(row =>
		statutoryBookForClassification(row.beneficiaryType)
	)
	if (mappedBreakdown.length) {
		for (const row of mappedBreakdown)
			addBucket(buckets, row.beneficiaryType, toCents(row.discountAmount))
		return buckets
	}
	if (statutoryBookForClassification(invoice.beneficiaryIdType)) {
		const statutory = toCents(invoice.scPwdDiscount)
		addBucket(
			buckets,
			invoice.beneficiaryIdType,
			statutory > 0 ? statutory : toCents(invoice.discountAmount)
		)
		return buckets
	}
	for (const discount of asRows(invoice.salesDiscounts))
		addBucket(buckets, discount.discountType, toCents(discount.amount))
	return buckets
}

function documentNo(invoice: SummaryInvoice) {
	return invoice.invoiceNo?.trim() || invoice.receiptNo?.trim() || null
}

function compareDocumentNo(left: string, right: string) {
	return left.localeCompare(right, undefined, { numeric: true, sensitivity: "base" })
}

/**
 * X readings use the selected period. Z readings pass the same business day as
 * both bounds. Net sales is the posted invoice net minus returns. Voids stay
 * out of gross and net. Refunds are reported on their own so a return that was
 * also refunded is not deducted twice. The accumulated grand total is every
 * posted net sale through the period end, minus returns through that day.
 */
export function buildSalesSummary(input: {
	from: string
	to: string
	invoices: readonly SummaryInvoice[]
	adjustments?: readonly SummaryAdjustment[]
}): SalesSummaryFigures {
	let gross = 0
	let vatable = 0
	let exempt = 0
	let zeroRated = 0
	let vat = 0
	let net = 0
	let voids = 0
	let grand = 0
	let transactionCount = 0
	const discounts = emptyBuckets()
	const numbers: string[] = []

	for (const invoice of input.invoices) {
		const throughEnd = inBusinessPeriod(invoice.transactionAt, null, input.to)
		const inPeriod = inBusinessPeriod(invoice.transactionAt, input.from, input.to)
		const active = ACTIVE_STATUSES.has(invoice.status)
		if (active && throughEnd) grand += toCents(invoice.netAmount)
		if (!inPeriod) continue
		if (invoice.status === "voided") {
			voids += toCents(invoice.grossAmount)
			continue
		}
		if (!active) continue
		transactionCount += 1
		gross += toCents(invoice.grossAmount)
		vatable += toCents(invoice.vatableAmount)
		exempt += toCents(invoice.vatExemptAmount)
		zeroRated += toCents(invoice.zeroRatedAmount)
		vat += toCents(invoice.outputVatAmount)
		net += toCents(invoice.netAmount)
		const buckets = discountBuckets(invoice)
		for (const key of Object.keys(buckets) as Array<keyof DiscountBuckets>)
			discounts[key] += buckets[key]
		const number = documentNo(invoice)
		if (number) numbers.push(number)
	}

	let returns = 0
	let returnsThroughEnd = 0
	let refunds = 0
	for (const adjustment of input.adjustments ?? []) {
		const amount = toCents(adjustment.amount)
		if (adjustment.kind === "return" && inBusinessPeriod(adjustment.at, null, input.to))
			returnsThroughEnd += amount
		if (!inBusinessPeriod(adjustment.at, input.from, input.to)) continue
		if (adjustment.kind === "return") returns += amount
		if (adjustment.kind === "refund") refunds += amount
	}

	numbers.sort(compareDocumentNo)
	return {
		periodStart: input.from,
		periodEnd: input.to,
		beginningSiNo: numbers[0] ?? null,
		endingSiNo: numbers[numbers.length - 1] ?? null,
		grossSales: moneyFromCents(gross),
		vatableSales: moneyFromCents(vatable),
		outputVat: moneyFromCents(vat),
		vatExemptSales: moneyFromCents(exempt),
		zeroRatedSales: moneyFromCents(zeroRated),
		seniorCitizenDiscount: moneyFromCents(discounts.senior_citizen),
		pwdDiscount: moneyFromCents(discounts.pwd),
		naacDiscount: moneyFromCents(discounts.national_athlete_coach),
		soloParentDiscount: moneyFromCents(discounts.solo_parent),
		movDiscount: moneyFromCents(discounts.mov),
		returns: moneyFromCents(returns),
		voids: moneyFromCents(voids),
		refunds: moneyFromCents(refunds),
		netSales: moneyFromCents(net - returns),
		accumulatedGrandTotal: moneyFromCents(grand - returnsThroughEnd),
		transactionCount,
	}
}
