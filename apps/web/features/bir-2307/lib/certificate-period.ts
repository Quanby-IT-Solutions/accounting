import { create2551QPeriod, parse2551QYear } from "@/features/bir-compliance/lib/2551q-period"

export { parse2551QYear as parseBir2307Year }

export function currentBir2307Period(now = new Date()) {
	const parts = new Intl.DateTimeFormat("en", {
		timeZone: "Asia/Manila",
		year: "numeric",
		month: "numeric",
	}).formatToParts(now)
	return create2551QPeriod(
		Number(parts.find(part => part.type === "year")?.value),
		Math.ceil(Number(parts.find(part => part.type === "month")?.value) / 3),
		now
	)
}

export function bir2307Period(year: string, quarter: number) {
	const parsed = parse2551QYear(year)
	return parsed === null ? null : create2551QPeriod(parsed, quarter)
}

export function bir2307MonthlyLabels(quarter: number) {
	return Array.from({ length: 3 }, (_, index) =>
		new Intl.DateTimeFormat("en-PH", { timeZone: "UTC", month: "short" }).format(
			new Date(Date.UTC(2026, (quarter - 1) * 3 + index, 1))
		)
	)
}

/** Standard furnishing date, not a return filing deadline or holiday-adjusted date. */
export function bir2307FurnishingDate(year: string, quarter: number) {
	const period = bir2307Period(year, quarter)
	if (!period) return null
	const date = new Date(Date.UTC(period.year, quarter * 3, 20))
	return date.getUTCFullYear() <= 9999 ? date.toISOString().slice(0, 10) : null
}
