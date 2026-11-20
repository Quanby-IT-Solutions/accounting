import {
	addDays,
	daysBetween,
	filingCadence,
	pickReminderTrigger,
	recentFilingPeriods,
	reminderStateForRecord,
} from "./bir-filing-reminders.rules"

describe("BIR filing reminder rules", () => {
	it("maps forms to their filing cadence", () => {
		expect(filingCadence("0619-E")).toBe("monthly")
		expect(filingCadence("0619E")).toBe("monthly")
		expect(filingCadence("1601-EQ")).toBe("quarterly")
		expect(filingCadence("1604-E")).toBe("annual")
		expect(filingCadence("0605")).toBeNull()
		expect(filingCadence("not-a-form")).toBeNull()
	})

	it("skips quarter-end months for 0619-E and 0619-F", () => {
		const periods = recentFilingPeriods("0619-E", "2026-11-16", 3)
		expect(periods.map(period => period.key)).toEqual(["2026-10", "2026-08", "2026-07"])
		expect(periods[0]).toEqual({ key: "2026-10", start: "2026-10-01", end: "2026-10-31" })
		// 1601-C is monthly for every month, including quarter-end.
		expect(recentFilingPeriods("1601-C", "2026-11-16", 3).map(period => period.key)).toEqual([
			"2026-10",
			"2026-09",
			"2026-08",
		])
	})

	it("builds calendar quarter and year keys", () => {
		expect(recentFilingPeriods("1601-EQ", "2026-11-16", 2)).toEqual([
			{ key: "2026-Q3", start: "2026-08-01", end: "2026-09-30" },
			{ key: "2026-Q2", start: "2026-05-01", end: "2026-06-30" },
		])
		expect(recentFilingPeriods("1604-E", "2026-11-16", 2)).toEqual([
			{ key: "2025", start: "2025-01-01", end: "2025-12-31" },
			{ key: "2024", start: "2024-01-01", end: "2024-12-31" },
		])
	})

	it("counts days across month and year boundaries", () => {
		expect(daysBetween("2026-10-31", "2026-11-10")).toBe(10)
		expect(addDays("2026-12-31", 1)).toBe("2027-01-01")
		expect(addDays("2026-03-01", -1)).toBe("2026-02-28")
	})

	const rungCases: Array<{
		name: string
		periodEnd: string
		dueDate: string
		offset: number
		expected: string | null
	}> = [
		{ name: "20 days early", offset: 20, expected: null },
		{ name: "10 days early", offset: 10, expected: "due_10" },
		{ name: "7 days early", offset: 7, expected: "due_10" },
		{ name: "4 days early", offset: 4, expected: "due_10" },
		{ name: "3 days early", offset: 3, expected: "due_3" },
		{ name: "1 day early", offset: 1, expected: "due_1" },
		{ name: "on the due date", offset: 0, expected: "due_day" },
		{ name: "1 day late", offset: -1, expected: "overdue_1" },
		{ name: "7 days late", offset: -7, expected: "overdue_7" },
		{ name: "30 days late", offset: -30, expected: "overdue_30" },
	].map(row => ({ periodEnd: "2026-10-31", dueDate: "2026-11-10", ...row }))

	it.each(rungCases)("picks the rung $name", ({ periodEnd, dueDate, offset, expected }) => {
		const today = addDays(dueDate, -offset)
		expect(
			pickReminderTrigger({
				periodEnd,
				dueDate,
				today,
				state: "open",
				sentTriggers: [],
			})
		).toBe(expected)
	})

	it("announces a period as ready only just after it closes", () => {
		const base = { periodEnd: "2026-03-31", dueDate: "2026-04-30", state: "open" as const }
		expect(pickReminderTrigger({ ...base, today: "2026-03-31", sentTriggers: [] })).toBeNull()
		expect(pickReminderTrigger({ ...base, today: "2026-04-01", sentTriggers: [] })).toBe(
			"available"
		)
		expect(pickReminderTrigger({ ...base, today: "2026-04-06", sentTriggers: [] })).toBeNull()
	})

	it("never repeats a rung, but later rungs still fire", () => {
		const base = {
			periodEnd: "2026-10-31",
			dueDate: "2026-11-10",
			state: "open" as const,
		}
		expect(
			pickReminderTrigger({ ...base, today: "2026-11-07", sentTriggers: ["due_3"] })
		).toBeNull()
		// due_3 already sent, but due_1 has not — it should still fire on day 1.
		expect(
			pickReminderTrigger({
				...base,
				today: "2026-11-09",
				sentTriggers: ["due_10", "due_3"],
			})
		).toBe("due_1")
		expect(
			pickReminderTrigger({
				...base,
				today: "2026-11-10",
				sentTriggers: ["due_10", "due_3", "due_1"],
			})
		).toBe("due_day")
	})

	it("stays silent for a satisfied or waived period", () => {
		const base = {
			periodEnd: "2026-10-31",
			dueDate: "2026-11-10",
			today: "2026-11-09",
			sentTriggers: [],
		}
		expect(pickReminderTrigger({ ...base, state: "satisfied" })).toBeNull()
		expect(pickReminderTrigger({ ...base, state: "waived" })).toBeNull()
	})

	it("honours a snooze until its date, then resumes the current rung", () => {
		const base = {
			periodEnd: "2026-10-31",
			dueDate: "2026-11-10",
			state: "open" as const,
			sentTriggers: [],
		}
		expect(
			pickReminderTrigger({ ...base, today: "2026-11-07", snoozedUntil: "2026-11-08" })
		).toBeNull()
		expect(
			pickReminderTrigger({ ...base, today: "2026-11-08", snoozedUntil: "2026-11-08" })
		).toBe("due_3")
	})

	it("keeps a period open only while its return is voided or absent", () => {
		expect(reminderStateForRecord(undefined)).toBe("open")
		expect(reminderStateForRecord("voided")).toBe("open")
		expect(reminderStateForRecord("Draft")).toBe("satisfied")
		expect(reminderStateForRecord("finalized")).toBe("satisfied")
	})
})
