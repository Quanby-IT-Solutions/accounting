const MANILA_OFFSET_MS = 8 * 60 * 60 * 1000

/** Calendar dates a stored instant can represent: UTC midnight and Philippine midnight. */
export function observedBusinessDates(value: Date | string | null | undefined): string[] {
	if (value === null || value === undefined || value === "") return []
	if (typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value)) return [value]
	const date = value instanceof Date ? value : new Date(value)
	if (Number.isNaN(date.getTime())) return []
	const utc = date.toISOString().slice(0, 10)
	const manila = new Date(date.getTime() + MANILA_OFFSET_MS).toISOString().slice(0, 10)
	return utc === manila ? [utc] : [utc, manila]
}

export function displayBusinessDate(value: Date | string | null | undefined) {
	if (typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value)) return value
	const dates = observedBusinessDates(value)
	if (!dates.length) return ""
	const date = value instanceof Date ? value : new Date(value as string)
	return new Date(date.getTime() + MANILA_OFFSET_MS).toISOString().slice(0, 10)
}

export function inBusinessPeriod(
	value: Date | string | null | undefined,
	from?: string | null,
	to?: string | null
) {
	const dates = observedBusinessDates(value)
	if (!dates.length) return false
	return dates.some(
		date =>
			(from === null || from === undefined || from === "" || date >= from) &&
			(to === null || to === undefined || to === "" || date <= to)
	)
}

export function moneyFromCents(cents: number) {
	const sign = cents < 0 ? "-" : ""
	const absolute = Math.abs(Math.round(cents))
	return `${sign}${Math.trunc(absolute / 100)}.${String(absolute % 100).padStart(2, "0")}`
}

export function toCents(value: string | number | null | undefined) {
	const parsed = Number(value ?? 0)
	if (!Number.isFinite(parsed)) return 0
	return Math.round(parsed * 100)
}
