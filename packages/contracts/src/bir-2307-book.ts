import type { CwtBookAllocation, CwtBookLine, CwtDirection, CwtFormData } from "./bir-2307.js"

const MAX_AMOUNT_CENTS = 999_999_999_999n
const MAX_SECTION_ROWS = 10
type Row = CwtFormData["incomeRows"][number]
type Group = {
	section: "income" | "business"
	atc: string
	incomePayment: string
	months: [bigint, bigint, bigint]
	taxWithheld: bigint
}

function cents(value: string, label: string) {
	if (typeof value !== "string" || !/^\d{1,14}(?:\.\d{1,2})?$/.test(value.trim()))
		throw new Error(`${label}: use a nonnegative amount with at most two decimal places.`)
	const [whole, fraction = ""] = value.trim().split(".")
	const amount = BigInt(whole!) * 100n + BigInt(fraction.padEnd(2, "0"))
	if (amount > MAX_AMOUNT_CENTS)
		throw new Error(`${label} exceeds the supported certificate amount limit of 9,999,999,999.99.`)
	return amount
}

function money(value: bigint) {
	return `${value / 100n}.${String(value % 100n).padStart(2, "0")}`
}

function validDate(value: string) {
	if (
		typeof value !== "string" ||
		!/^\d{4}-\d{2}-\d{2}$/.test(value) ||
		Number(value.slice(0, 4)) < 1900
	)
		return false
	const date = new Date(`${value}T00:00:00Z`)
	return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value
}

function positiveId(value: number) {
	return Number.isSafeInteger(value) && value > 0
}

/**
 * Aggregate reviewed allocations against fresh posted-ledger snapshots, never a rate lookup.
 * The caller must verify tenant, party, EWT account classification, posting/reversal status,
 * invoice-base allocations and cross-certificate claims before supplying these snapshots.
 */
export function aggregateCwtBookAllocations(
	allocations: readonly CwtBookAllocation[],
	snapshots: readonly CwtBookLine[],
	period: { direction: CwtDirection; year: number; quarter: number }
): { incomeRows: Row[]; businessRows: Row[] } {
	if (
		!period ||
		!["sales", "purchases"].includes(period.direction) ||
		!Number.isInteger(period.year) ||
		period.year < 1900 ||
		period.year > 9999 ||
		!Number.isInteger(period.quarter) ||
		period.quarter < 1 ||
		period.quarter > 4
	)
		throw new Error("Choose a valid certificate direction, calendar year and quarter.")
	if (!Array.isArray(allocations) || !Array.isArray(snapshots))
		throw new Error("Supply the reviewed book allocations and their current journal lines.")
	const firstMonth = (period.quarter - 1) * 3 + 1
	const lastMonth = firstMonth + 2
	const start = `${period.year}-${String(firstMonth).padStart(2, "0")}-01`
	const end = `${period.year}-${String(lastMonth).padStart(2, "0")}-${new Date(Date.UTC(period.year, lastMonth, 0)).getUTCDate()}`
	const lines = new Map<number, CwtBookLine>()
	for (const line of snapshots) {
		if (!line || !positiveId(line.id)) throw new Error("A current journal line has an invalid ID.")
		if (lines.has(line.id))
			throw new Error("The current book snapshots contain a duplicate journal line.")
		lines.set(line.id, line)
	}
	const seen = new Set<number>()
	const groups = new Map<string, Group>()
	const totals = { income: { base: 0n, tax: 0n }, business: { base: 0n, tax: 0n } }
	for (const allocation of allocations) {
		if (!allocation || !positiveId(allocation.sourceId) || !positiveId(allocation.journalLineId))
			throw new Error("Every book allocation needs a valid source and journal line ID.")
		const label = `Book allocation for source ${allocation.sourceId}`
		if (allocation.confirmed !== true)
			throw new Error(`${label} requires explicit EWT review confirmation.`)
		if (seen.has(allocation.journalLineId))
			throw new Error("A journal tax line can only be allocated once in a certificate.")
		seen.add(allocation.journalLineId)
		const line = lines.get(allocation.journalLineId)
		if (!line)
			throw new Error(
				`${label}: the selected posted journal line is unavailable. Reload the books.`
			)
		if (line.sourceId !== null && line.sourceId !== allocation.sourceId)
			throw new Error(`${label}: the journal line belongs to a different invoice.`)
		if (
			!validDate(allocation.recognitionDate) ||
			allocation.recognitionDate < start ||
			allocation.recognitionDate > end
		)
			throw new Error(
				`${label}: use a valid recognition date within the selected calendar quarter.`
			)
		if (line.date !== allocation.recognitionDate)
			throw new Error(`${label}: recognition date must match the posted journal date.`)
		if (allocation.section !== "income" && allocation.section !== "business")
			throw new Error(`${label}: choose the income or business-tax withholding section.`)
		const section = allocation.section as Group["section"]
		const atc = typeof allocation.atc === "string" ? allocation.atc.trim().toUpperCase() : ""
		if (!/^[A-Z]{2}\d{3}$/.test(atc))
			throw new Error(`${label}: enter the verified withholding ATC.`)
		const incomePayment =
			typeof allocation.incomePayment === "string" ? allocation.incomePayment.trim() : ""
		if (!incomePayment || incomePayment.length > 100)
			throw new Error(`${label}: enter a concise income description within 100 characters.`)
		const base = cents(allocation.taxBase, `${label} income base`)
		const debit = cents(line.debitAmount, `${label} posted debit`)
		const credit = cents(line.creditAmount, `${label} posted credit`)
		const tax = period.direction === "sales" ? debit : credit
		const opposite = period.direction === "sales" ? credit : debit
		if (tax <= 0n || opposite !== 0n)
			throw new Error(
				period.direction === "sales"
					? `${label}: select a positive EWT tax-credit debit with zero credit.`
					: `${label}: select a positive EWT payable credit with zero debit.`
			)
		if (base <= 0n || tax > base)
			throw new Error(`${label}: the income base must be positive and cover the actual posted tax.`)
		const key = JSON.stringify([section, atc, incomePayment])
		const group: Group = groups.get(key) ?? {
			section,
			atc,
			incomePayment,
			months: [0n, 0n, 0n],
			taxWithheld: 0n,
		}
		const month = Number(allocation.recognitionDate.slice(5, 7)) - firstMonth
		group.months[month] = group.months[month]! + base
		group.taxWithheld += tax
		if (
			group.months.reduce((sum, value) => sum + value, 0n) > MAX_AMOUNT_CENTS ||
			group.taxWithheld > MAX_AMOUNT_CENTS
		)
			throw new Error(
				"A grouped certificate row exceeds the supported amount limit of 9,999,999,999.99."
			)
		groups.set(key, group)
		const total = totals[section]
		total.base += base
		total.tax += tax
		if (total.base > MAX_AMOUNT_CENTS || total.tax > MAX_AMOUNT_CENTS)
			throw new Error(
				"Certificate section totals exceed the supported amount limit of 9,999,999,999.99."
			)
	}
	const result: { incomeRows: Row[]; businessRows: Row[] } = { incomeRows: [], businessRows: [] }
	const ordered = [...groups.values()].sort((left, right) => {
		const a = JSON.stringify([left.atc, left.incomePayment]),
			b = JSON.stringify([right.atc, right.incomePayment])
		return a < b ? -1 : a > b ? 1 : 0
	})
	for (const group of ordered) {
		const rows = group.section === "income" ? result.incomeRows : result.businessRows
		if (rows.length >= MAX_SECTION_ROWS)
			throw new Error(
				"The official certificate has ten rows per section. Use another certificate for additional groups; no rows were dropped."
			)
		rows.push({
			incomePayment: group.incomePayment,
			atc: group.atc,
			firstMonth: money(group.months[0]),
			secondMonth: money(group.months[1]),
			thirdMonth: money(group.months[2]),
			taxWithheld: money(group.taxWithheld),
		})
	}
	return result
}
