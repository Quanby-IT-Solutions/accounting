const MANILA_UTC_OFFSET_MS = 8 * 60 * 60 * 1000
const DAY_MS = 24 * 60 * 60 * 1000

/** Calendar date used by Philippine books, journals, and posting periods. */
export function businessDateKey(date: Date) {
	return new Date(date.getTime() + MANILA_UTC_OFFSET_MS).toISOString().slice(0, 10)
}

/** Preserve the instant while making the Philippine calendar day explicit in exports. */
export function businessTimestamp(date: Date) {
	return new Date(date.getTime() + MANILA_UTC_OFFSET_MS).toISOString().replace(/Z$/, "+08:00")
}

/**
 * Returns the start of the Philippine business day that contains `date`.
 *
 * Date-only values from the UI are parsed as UTC by JavaScript, while the API
 * may run in a different server time zone. Doing the calculation in Manila's
 * fixed UTC+08:00 offset keeps sales windows consistent in every environment.
 */
export function startOfBusinessDay(date: Date) {
	const manilaClock = new Date(date.getTime() + MANILA_UTC_OFFSET_MS)
	return new Date(
		Date.UTC(manilaClock.getUTCFullYear(), manilaClock.getUTCMonth(), manilaClock.getUTCDate()) -
			MANILA_UTC_OFFSET_MS
	)
}

/** Returns 23:59:59.999 Asia/Manila for the business day containing `date`. */
export function endOfBusinessDay(date: Date) {
	return new Date(startOfBusinessDay(date).getTime() + DAY_MS - 1)
}
