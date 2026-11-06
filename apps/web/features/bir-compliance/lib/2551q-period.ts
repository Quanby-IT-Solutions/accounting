export type Bir2551QPeriod = {
	key: string
	label: string
	year: number
	quarter: number
	periodStart: string
	periodEnd: string
	isInProgress: boolean
	isFuture: boolean
}

export function parse2551QYear(value: string): number | null {
	const text = value.trim()
	return /^\d{4}$/.test(text) && Number(text) >= 1900 ? Number(text) : null
}

function manilaQuarter(now: Date) {
	const parts = new Intl.DateTimeFormat("en", {
		timeZone: "Asia/Manila",
		year: "numeric",
		month: "numeric",
	}).formatToParts(now)
	return {
		year: Number(parts.find(part => part.type === "year")?.value),
		quarter: Math.ceil(Number(parts.find(part => part.type === "month")?.value) / 3),
	}
}

export function create2551QPeriod(year: number, quarter: number, now = new Date()): Bir2551QPeriod {
	if (!Number.isInteger(year) || year < 1900 || year > 9999)
		throw new Error("Enter a return year between 1900 and 9999.")
	if (!Number.isInteger(quarter) || quarter < 1 || quarter > 4)
		throw new Error("Choose a return quarter from Q1 to Q4.")
	const current = manilaQuarter(now)
	const index = year * 4 + quarter
	const currentIndex = current.year * 4 + current.quarter
	return {
		key: `${year}-Q${quarter}`,
		label: `${year} · Q${quarter}`,
		year,
		quarter,
		periodStart: new Date(Date.UTC(year, (quarter - 1) * 3, 1)).toISOString().slice(0, 10),
		periodEnd: new Date(Date.UTC(year, quarter * 3, 0)).toISOString().slice(0, 10),
		isInProgress: index === currentIndex,
		isFuture: index > currentIndex,
	}
}

export function latestCompleted2551QPeriod(now = new Date()) {
	const { year, quarter } = manilaQuarter(now)
	return create2551QPeriod(quarter === 1 ? year - 1 : year, quarter === 1 ? 4 : quarter - 1, now)
}

export function isSame2551QPeriod(
	periodStart: string | null | undefined,
	periodEnd: string | null | undefined,
	selected: Pick<Bir2551QPeriod, "periodStart" | "periodEnd">
) {
	return (
		periodStart?.slice(0, 10) === selected.periodStart &&
		periodEnd?.slice(0, 10) === selected.periodEnd
	)
}
