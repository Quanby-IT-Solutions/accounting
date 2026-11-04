import { calculateBirDeadline, canonicalBirForm } from "@repo/contracts/bir-filing"

import { birFormPath, findBirForm } from "@/features/accounting-fmis/bir-form-catalog"

/** Satisfies the shared calculator's registration check. It is not a company filing start. */
const REGISTRATION_FLOOR = "2024-01-01"
const MONTHLY = new Set(["0619-E", "0619-F", "1601-C", "2000-DST"])
const QUARTERLY = new Set(["2550Q", "2551Q", "1701Q", "1702Q", "1601-EQ", "1601-FQ"])

export type UpcomingDeadline = {
	formNo: string
	label: string
	href: string
	due: Date
	dueLabel: string
}

function shiftMonth(year: number, month: number, delta: number) {
	const next = new Date(Date.UTC(year, month + delta, 1))
	return { year: next.getUTCFullYear(), month: next.getUTCMonth() }
}

function iso(year: number, month: number, day: number) {
	return new Date(Date.UTC(year, month, day)).toISOString().slice(0, 10)
}

function monthPeriod(year: number, month: number) {
	return { start: iso(year, month, 1), end: iso(year, month + 1, 0) }
}

function periodsFor(code: string, today: Date) {
	const year = today.getFullYear()
	const month = today.getMonth()
	if (MONTHLY.has(code)) {
		return Array.from({ length: 5 }, (_, index) => shiftMonth(year, month, index - 2))
			.filter(period => !(code === "0619-E" || code === "0619-F") || (period.month + 1) % 3 !== 0)
			.map(period => monthPeriod(period.year, period.month))
	}
	if (QUARTERLY.has(code)) {
		const periods = []
		for (let delta = -15; delta <= 6; delta += 1) {
			const period = shiftMonth(year, month, delta)
			if ((period.month + 1) % 3 !== 0) continue
			const start = shiftMonth(period.year, period.month, -2)
			periods.push({
				start: monthPeriod(start.year, start.month).start,
				end: monthPeriod(period.year, period.month).end,
			})
		}
		return periods
	}
	return [year - 1, year].map(periodYear => ({
		start: `${periodYear}-01-01`,
		end: `${periodYear}-12-31`,
	}))
}

/** Next base statutory dates from the shared BIR calculator. Adjustments stay on the form. */
export function upcomingBaseDeadlines(formCodes: readonly string[], today: Date) {
	const todayStart = new Date(today.getFullYear(), today.getMonth(), today.getDate()).getTime()
	const seen = new Set<string>()
	const deadlines: UpcomingDeadline[] = []
	for (const value of formCodes) {
		const code = canonicalBirForm(value)
		const entry = code ? findBirForm(code) : undefined
		if (!code || !entry || seen.has(code)) continue
		seen.add(code)
		let nextDue: string | null = null
		for (const period of periodsFor(code, today)) {
			try {
				const result = calculateBirDeadline(
					{
						formType: code,
						periodStart: period.start,
						periodEnd: period.end,
						filingChannel: "non_efps",
						fiscalYearEndMonth: 12,
					},
					[{ formType: code, filingStartDate: REGISTRATION_FLOOR }]
				)
				if (result.status !== "base_calculated" || !result.baseDueDate) continue
				const due = new Date(`${result.baseDueDate}T12:00:00`)
				if (due.getTime() < todayStart) continue
				if (!nextDue || result.baseDueDate < nextDue) nextDue = result.baseDueDate
			} catch {
				continue
			}
		}
		if (!nextDue) continue
		const due = new Date(`${nextDue}T12:00:00`)
		deadlines.push({
			formNo: entry.formNo,
			label: entry.shortTitle,
			href: birFormPath(entry.slug),
			due,
			dueLabel: new Intl.DateTimeFormat("en-PH", { month: "short", day: "numeric" }).format(due),
		})
	}
	return deadlines.sort((left, right) => left.due.getTime() - right.due.getTime()).slice(0, 3)
}
