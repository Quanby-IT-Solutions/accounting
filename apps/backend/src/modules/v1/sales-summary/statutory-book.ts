import { displayBusinessDate, inBusinessPeriod, moneyFromCents, toCents } from "./business-date"

export const STATUTORY_BOOKS = [
	"senior_citizen",
	"pwd",
	"national_athlete_coach",
	"solo_parent",
	"mov",
] as const

export type StatutoryBook = (typeof STATUTORY_BOOKS)[number]

export function statutoryBookForClassification(classification: string | null | undefined) {
	const value =
		classification
			?.trim()
			.toLowerCase()
			.replace(/[\s-]+/g, "_") ?? ""
	if (value === "senior_citizen" || value === "senior" || value === "sc") return "senior_citizen"
	if (value === "pwd") return "pwd"
	if (
		value === "national_athlete_coach" ||
		value === "national_athlete" ||
		value === "naac" ||
		value === "national_athletes_and_coaches"
	)
		return "national_athlete_coach"
	if (value === "solo_parent" || value === "sp") return "solo_parent"
	if (
		value === "mov" ||
		value === "medal_of_valor" ||
		value === "medal_of_valor_awardee" ||
		value === "medal_of_valor_dependent"
	)
		return "mov"
	return null
}

export type StatutoryAllocation = {
	classification: string
	name?: string | null
	idNo?: string | null
	tin?: string | null
	shareInclusive?: string | null
	vatExemptAmount?: string | null
	discount?: string | null
	net?: string | null
}

export type StatutoryBreakdown = {
	beneficiaryType?: string | null
	discountAmount?: string | null
}

export type StatutoryDiscountRow = {
	discountType: string
	beneficiaryName?: string | null
	beneficiaryIdNo?: string | null
	amount?: string | null
}

export type StatutoryBookInvoice = {
	transactionAt: Date | string | null
	invoiceNo: string | null
	receiptNo?: string | null
	beneficiaryIdType?: string | null
	beneficiaryIdNo?: string | null
	beneficiaryName?: string | null
	oscaPwdIdNo?: string | null
	customerTin?: string | null
	grossAmount?: string | null
	vatExemptAmount?: string | null
	scPwdDiscount?: string | null
	discountAmount?: string | null
	netAmount?: string | null
	groupAllocations?: StatutoryAllocation[] | null
	breakdown?: StatutoryBreakdown[] | null
	salesDiscounts?: StatutoryDiscountRow[] | null
}

export type StatutoryBookLine = {
	transactionDate: string
	beneficiaryName: string
	idNo: string
	tin: string | null
	invoiceNo: string
	grossSales: string
	vatExemptAmount: string
	discount: string
	net: string
}

function asRows<T>(value: readonly T[] | null | undefined): T[] {
	return Array.isArray(value)
		? value.filter((row): row is T => row !== null && typeof row === "object")
		: []
}

function invoiceNumber(invoice: StatutoryBookInvoice) {
	return invoice.invoiceNo?.trim() || invoice.receiptNo?.trim() || ""
}

function invoiceDiscountCents(invoice: StatutoryBookInvoice) {
	const statutory = toCents(invoice.scPwdDiscount)
	if (statutory > 0) return statutory
	return toCents(invoice.discountAmount)
}

/**
 * One row per beneficiary. Group allocations win when they name a statutory
 * classification. Otherwise the recorded breakdown, the invoice beneficiary,
 * and the discount ledger are each a fallback — a present but unmapped group
 * payload must not hide the invoice.
 */
export function statutoryBookLines(
	book: StatutoryBook,
	invoices: readonly StatutoryBookInvoice[],
	period?: { from?: string | null; to?: string | null }
): StatutoryBookLine[] {
	const lines: StatutoryBookLine[] = []
	for (const invoice of invoices) {
		if (!inBusinessPeriod(invoice.transactionAt, period?.from, period?.to)) continue
		const invoiceNo = invoiceNumber(invoice)
		if (!invoiceNo) continue
		const transactionDate = displayBusinessDate(invoice.transactionAt)
		const mappedGroup = asRows(invoice.groupAllocations).filter(row =>
			statutoryBookForClassification(row.classification)
		)
		if (mappedGroup.length) {
			for (const row of mappedGroup) {
				if (statutoryBookForClassification(row.classification) !== book) continue
				lines.push({
					transactionDate,
					beneficiaryName: row.name?.trim() || invoice.beneficiaryName?.trim() || "Beneficiary",
					idNo:
						row.idNo?.trim() ||
						invoice.beneficiaryIdNo?.trim() ||
						invoice.oscaPwdIdNo?.trim() ||
						"",
					tin: row.tin?.trim() || invoice.customerTin?.trim() || null,
					invoiceNo,
					grossSales: moneyFromCents(toCents(row.shareInclusive ?? invoice.grossAmount)),
					vatExemptAmount: moneyFromCents(toCents(row.vatExemptAmount ?? invoice.vatExemptAmount)),
					discount: moneyFromCents(toCents(row.discount)),
					net: moneyFromCents(toCents(row.net ?? invoice.netAmount)),
				})
			}
			continue
		}

		const mappedBreakdown = asRows(invoice.breakdown).filter(row =>
			statutoryBookForClassification(row.beneficiaryType)
		)
		if (mappedBreakdown.length) {
			const mine = mappedBreakdown.filter(
				row => statutoryBookForClassification(row.beneficiaryType) === book
			)
			if (!mine.length) continue
			lines.push({
				transactionDate,
				beneficiaryName: invoice.beneficiaryName?.trim() || "Beneficiary",
				idNo: invoice.beneficiaryIdNo?.trim() || invoice.oscaPwdIdNo?.trim() || "",
				tin: invoice.customerTin?.trim() || null,
				invoiceNo,
				grossSales: moneyFromCents(toCents(invoice.grossAmount)),
				vatExemptAmount: moneyFromCents(toCents(invoice.vatExemptAmount)),
				discount: moneyFromCents(mine.reduce((sum, row) => sum + toCents(row.discountAmount), 0)),
				net: moneyFromCents(toCents(invoice.netAmount)),
			})
			continue
		}

		if (statutoryBookForClassification(invoice.beneficiaryIdType) === book) {
			lines.push({
				transactionDate,
				beneficiaryName: invoice.beneficiaryName?.trim() || "Beneficiary",
				idNo: invoice.beneficiaryIdNo?.trim() || invoice.oscaPwdIdNo?.trim() || "",
				tin: invoice.customerTin?.trim() || null,
				invoiceNo,
				grossSales: moneyFromCents(toCents(invoice.grossAmount)),
				vatExemptAmount: moneyFromCents(toCents(invoice.vatExemptAmount)),
				discount: moneyFromCents(invoiceDiscountCents(invoice)),
				net: moneyFromCents(toCents(invoice.netAmount)),
			})
			continue
		}

		for (const discount of asRows(invoice.salesDiscounts)) {
			if (statutoryBookForClassification(discount.discountType) !== book) continue
			lines.push({
				transactionDate,
				beneficiaryName:
					discount.beneficiaryName?.trim() || invoice.beneficiaryName?.trim() || "Beneficiary",
				idNo:
					discount.beneficiaryIdNo?.trim() ||
					invoice.beneficiaryIdNo?.trim() ||
					invoice.oscaPwdIdNo?.trim() ||
					"",
				tin: invoice.customerTin?.trim() || null,
				invoiceNo,
				grossSales: moneyFromCents(toCents(invoice.grossAmount)),
				vatExemptAmount: moneyFromCents(toCents(invoice.vatExemptAmount)),
				discount: moneyFromCents(toCents(discount.amount)),
				net: moneyFromCents(toCents(invoice.netAmount)),
			})
		}
	}
	return lines.sort((left, right) =>
		`${left.transactionDate}${left.invoiceNo}`.localeCompare(
			`${right.transactionDate}${right.invoiceNo}`
		)
	)
}
