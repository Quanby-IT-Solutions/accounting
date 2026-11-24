import { canonicalBirForm } from "@repo/contracts/bir-filing"

/**
 * Pure reminder rules. No database, no clock: callers pass the dates they want
 * evaluated so every branch can be tested without waiting for a real deadline.
 */

export type FilingCadence = "monthly" | "quarterly" | "annual"

/** 0619-E/0619-F are only required for the first two months of a quarter. */
const QUARTER_END_EXEMPT_MONTHLY = new Set(["0619-E", "0619-F"])
const MONTHLY_FORMS = new Set(["0619-E", "0619-F", "1601-C", "2000-DST"])
const QUARTERLY_FORMS = new Set(["2550Q", "2551Q", "1701Q", "1702Q", "1601-EQ", "1601-FQ"])
const ANNUAL_FORMS = new Set([
	"1604-C",
	"1604-E",
	"1604-F",
	"1700",
	"1701",
	"1701-MS",
	"1701A",
	"1702-EX",
	"1702-RT",
	"1702-MX",
])

export const REMINDER_TRIGGERS = [
	"available",
	"due_10",
	"due_3",
	"due_1",
	"due_day",
	"overdue_1",
	"overdue_7",
	"overdue_30",
] as const

export type ReminderTrigger = (typeof REMINDER_TRIGGERS)[number]
export type ReminderState = "open" | "satisfied" | "waived"

/** "Now ready" only makes sense for a few days after a period closes. */
const AVAILABLE_WINDOW_DAYS = 5

export type FilingPeriod = {
	/** Comparable identity: "2026-10", "2026-Q3", "2026". */
	key: string
	start: string
	end: string
}

function iso(year: number, month: number, day: number) {
	return new Date(Date.UTC(year, month, day)).toISOString().slice(0, 10)
}

function parts(value: string) {
	const [year, month, day] = value.split("-").map(Number)
	return { year: year!, month: month! - 1, day: day! }
}

export function addDays(value: string, days: number) {
	const { year, month, day } = parts(value)
	return iso(year, month, day + days)
}

export function daysBetween(from: string, to: string) {
	const start = Date.parse(`${from}T00:00:00Z`)
	const end = Date.parse(`${to}T00:00:00Z`)
	if (!Number.isFinite(start) || !Number.isFinite(end)) return Number.NaN
	return Math.round((end - start) / 86_400_000)
}

export function filingCadence(formType: unknown): FilingCadence | null {
	const code = canonicalBirForm(formType)
	if (!code) return null
	if (MONTHLY_FORMS.has(code)) return "monthly"
	if (QUARTERLY_FORMS.has(code)) return "quarterly"
	if (ANNUAL_FORMS.has(code)) return "annual"
	return null
}

/**
 * Most recent completed periods, newest first. Quarterly and annual keys use
 * calendar periods; forms that need a fiscal year end must be filtered out by
 * the caller until that mapping is verified.
 */
export function recentFilingPeriods(
	formType: unknown,
	asOf: string,
	count = 3
): FilingPeriod[] {
	const code = canonicalBirForm(formType)
	const cadence = filingCadence(code)
	if (!code || !cadence || !/^\d{4}-\d{2}-\d{2}$/.test(asOf)) return []
	const { year, month } = parts(asOf)
	const periods: FilingPeriod[] = []
	if (cadence === "monthly") {
		const skipQuarterEnd = QUARTER_END_EXEMPT_MONTHLY.has(code)
		for (let offset = 0; periods.length < count && offset < count * 4; offset += 1) {
			// The most recent *completed* month, so the current month is never expected yet.
			const end = iso(year, month - offset, 0)
			const endMonth = Number(end.slice(5, 7))
			if (skipQuarterEnd && endMonth % 3 === 0) continue
			periods.push({ key: end.slice(0, 7), start: iso(year, month - offset - 1, 1), end })
		}
		return periods
	}
	if (cadence === "quarterly") {
		for (let offset = 0; periods.length < count && offset < count * 4; offset += 1) {
			const end = iso(year, month - offset, 0)
			const endMonth = Number(end.slice(5, 7))
			if (endMonth % 3 !== 0) continue
			periods.push({
				key: `${end.slice(0, 4)}-Q${Math.ceil(endMonth / 3)}`,
				start: iso(year, month - offset - 2, 1),
				end,
			})
		}
		return periods
	}
	for (let offset = 1; periods.length < count; offset += 1) {
		const target = year - offset
		periods.push({ key: String(target), start: iso(target, 0, 1), end: iso(target, 11, 31) })
	}
	return periods
}

/**
 * Highest reminder rung reached but not yet sent. One notification per call at
 * most: a missed run never floods the bell with the rungs it skipped.
 */
export function pickReminderTrigger(input: {
	periodEnd: string
	dueDate: string
	today: string
	state: ReminderState
	sentTriggers: readonly string[]
	snoozedUntil?: string | null
}): ReminderTrigger | null {
	if (input.state !== "open") return null
	if (input.snoozedUntil && input.today < input.snoozedUntil) return null
	const sent = new Set(input.sentTriggers)
	const remaining = daysBetween(input.today, input.dueDate)
	const dueRung: ReminderTrigger | null =
		remaining <= -30
			? "overdue_30"
			: remaining <= -7
				? "overdue_7"
				: remaining <= -1
					? "overdue_1"
					: remaining === 0
						? "due_day"
						: remaining === 1
							? "due_1"
							: remaining <= 3
								? "due_3"
							: remaining <= 10
								? "due_10"
								: null
	if (dueRung) return sent.has(dueRung) ? null : dueRung
	const afterPeriodEnd = daysBetween(input.periodEnd, input.today)
	if (
		afterPeriodEnd >= 1 &&
		afterPeriodEnd <= AVAILABLE_WINDOW_DAYS &&
		!sent.has("available")
	)
		return "available"
	return null
}

/** Reminders stop the moment a non-voided return exists for the period. */
export function reminderStateForRecord(status: unknown): ReminderState {
	const value = typeof status === "string" ? status.trim().toLowerCase() : ""
	// A draft is work in progress, not a filed return: it does not satisfy
	// the filing obligation, so reminders keep firing until a real submission.
	if (!value || value === "voided" || value === "draft") return "open"
	return "satisfied"
}
