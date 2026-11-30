/** BIR reports are read in Philippine time. A stored UTC instant can fall on the next Manila date. */
export function adjustmentCalendarDay(issuedAt: Date, timeZone: "UTC" | "Asia/Manila") {
	return new Intl.DateTimeFormat("en-CA", {
		timeZone,
		year: "numeric",
		month: "2-digit",
		day: "2-digit",
	}).format(issuedAt)
}

/**
 * Inclusive period for both the on-screen summary and the PDF/CSV export.
 * A document is in the period when its UTC calendar day or its Asia/Manila
 * calendar day falls on from..to. The two callers must not each invent a bound.
 */
export function adjustmentCoversIssuedAt(issuedAt: Date | string, from: string, to: string) {
	const date = issuedAt instanceof Date ? issuedAt : new Date(issuedAt)
	if (!Number.isFinite(date.getTime())) return false
	return [adjustmentCalendarDay(date, "UTC"), adjustmentCalendarDay(date, "Asia/Manila")].some(
		day => day >= from && day <= to
	)
}

export function shiftIsoDate(isoDate: string, days: number) {
	const [year, month, day] = isoDate.split("-").map(Number)
	const date = new Date(Date.UTC(year ?? 0, (month ?? 1) - 1, day ?? 1))
	date.setUTCDate(date.getUTCDate() + days)
	return date.toISOString().slice(0, 10)
}
