/**
 * EWT quarterly amendment rules shared by the 1601-EQ tracker and notice card.
 *
 * Everything here is derived from form records at read time. Nothing is stored,
 * so a deleted or voided 0619-E stays visible for as long as it is missing
 * instead of only until a background job stops looking at that period.
 */

export type BirFormLike = {
	id: number | string
	status?: string | null
	formData?: unknown
}

type QuarterFormData = {
	year?: unknown
	quarter?: unknown
	firstMonthRemittance?: unknown
	secondMonthRemittance?: unknown
}

const SUBMITTED_STATUSES = new Set(["submitted", "filed"])

export function isSubmittedForm(record: BirFormLike) {
	return (
		typeof record.status === "string" &&
		SUBMITTED_STATUSES.has(record.status.trim().toLowerCase())
	)
}

export function quarterKey(year: number, quarter: number) {
	return `${year}-Q${quarter}`
}

export function monthKey(year: number, month: number) {
	return `${year}-${String(month).padStart(2, "0")}`
}

function quarterOf(record: BirFormLike) {
	const data = record.formData as QuarterFormData | null
	const year = Number(data?.year)
	const quarter = Number(data?.quarter)
	if (!Number.isInteger(year) || year < 1900 || year > 9999) return null
	if (!Number.isInteger(quarter) || quarter < 1 || quarter > 4) return null
	return { year, quarter }
}

function amount(value: unknown) {
	const parsed = Number(String(value ?? "").replace(/,/g, ""))
	return Number.isFinite(parsed) ? parsed : 0
}

/** Latest submitted 1601-EQ per year+quarter, keyed by `YYYY-Qn`. */
export function latestSubmittedByQuarter(forms: readonly BirFormLike[]) {
	const map = new Map<string, BirFormLike>()
	for (const form of forms) {
		if (!isSubmittedForm(form)) continue
		const identity = quarterOf(form)
		if (!identity) continue
		const key = quarterKey(identity.year, identity.quarter)
		const current = map.get(key)
		// The highest id is the most recent amendment: submitted rows are never
		// updated in place, a replacement is a new row.
		if (!current || Number(form.id) > Number(current.id)) map.set(key, form)
	}
	return map
}

/** Months that already have a submitted 0619-E, as `YYYY-MM` keys. */
export function submitted0619EMonths(forms: readonly BirFormLike[]) {
	const months = new Set<string>()
	for (const form of forms) {
		if (!isSubmittedForm(form)) continue
		const data = form.formData as { monthOf?: unknown } | null
		const value = typeof data?.monthOf === "string" ? data.monthOf.trim() : ""
		if (/^\d{4}-\d{2}$/.test(value)) months.add(value)
	}
	return months
}

/**
 * A quarter is blocked when its filed return credits a month but that month no
 * longer has a submitted 0619-E. A zero remittance is not blocked: removing that
 * form changes nothing on the quarterly return, so there is nothing to replace.
 */
export function blockedMonthsForQuarter(
	data: unknown,
	submittedMonths: ReadonlySet<string>
) {
	const form = data as QuarterFormData | null
	const year = Number(form?.year)
	const quarter = Number(form?.quarter)
	if (!Number.isInteger(year) || !Number.isInteger(quarter)) return []
	if (quarter < 1 || quarter > 4) return []
	const first = quarter * 3 - 2
	const second = quarter * 3 - 1
	const blocked: number[] = []
	if (
		amount(form?.firstMonthRemittance) > 0 &&
		!submittedMonths.has(monthKey(year, first))
	)
		blocked.push(first)
	if (
		amount(form?.secondMonthRemittance) > 0 &&
		!submittedMonths.has(monthKey(year, second))
	)
		blocked.push(second)
	return blocked
}

/** Blocked quarters for a form list, keyed by `YYYY-Qn`. */
export function blockedQuarterKeys(
	quarterlyForms: readonly BirFormLike[],
	submittedMonths: ReadonlySet<string>
) {
	const keys = new Set<string>()
	for (const [key, form] of latestSubmittedByQuarter(quarterlyForms)) {
		if (blockedMonthsForQuarter(form.formData, submittedMonths).length > 0) keys.add(key)
	}
	return keys
}
