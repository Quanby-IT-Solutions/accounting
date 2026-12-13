import {
	accountingRecordModule,
	newAccountingRecord,
	parseAccountingRecord,
} from "./accounting-records.model"

describe("persisted supporting accounting records", () => {
	const schedule = {
		scheduleType: "Inventory Listing",
		period: "October 2026",
		owner: "Accounting team",
		status: "Scheduled",
		dueDate: "2026-10-31",
		notes: "Demonstration schedule.",
	}

	it("restricts persistence to the four implemented modules", () => {
		expect(accountingRecordModule("schedules")).toBe("schedules")
		expect(accountingRecordModule("backup-disaster-recovery")).toBe("backup-disaster-recovery")
		expect(accountingRecordModule("payroll")).toBe("payroll")
		expect(accountingRecordModule("time-sheets")).toBe("time-sheets")
		expect(accountingRecordModule("company-profile")).toBeNull()
		expect(accountingRecordModule("__proto__")).toBeNull()
	})

	const timeSheet = {
		employee: "Employee A",
		period: "2026-10-01 to 2026-10-15",
		regularHours: "80",
		overtimeHours: "2.5",
		status: "Submitted",
	}
	const payroll = {
		payrollPeriod: "2026-10-01 to 2026-10-15",
		employees: "2",
		grossPayroll: "15000.50",
		deductions: "2000.25",
		netPayroll: "13000.25",
		payDate: "2026-10-16",
		status: "For Review",
	}
	const payrollPlan = {
		payFrequency: "Semi-monthly",
		year: "2028",
		month: "02",
		payPeriod: "Second half",
		payrollType: "Regular",
	}

	it("preserves omitted payroll plan metadata when a legacy form edits a saved plan", () => {
		const saved = newAccountingRecord(
			"payroll",
			parseAccountingRecord("payroll", { ...payroll, ...payrollPlan })
		)
		const legacyEdit = parseAccountingRecord("payroll", {
			...payroll,
			id: saved.id,
			updatedAt: saved.updatedAt,
			notes: "Revised note",
		})
		expect(saved.payrollPeriod).toBe("February 2028 · Second half")
		expect({ ...saved, ...legacyEdit }).toMatchObject({ ...payrollPlan, notes: "Revised note" })
		expect(() =>
			parseAccountingRecord("payroll", { ...payroll, ...payrollPlan, payrollType: "Unrecognized" })
		).toThrow("Choose a supported payroll type.")
	})

	it("accepts actual employee hours and payroll totals with their own statuses", () => {
		expect(parseAccountingRecord("time-sheets", timeSheet)).toMatchObject(timeSheet)
		expect(parseAccountingRecord("payroll", payroll)).toMatchObject(payroll)
		expect(
			parseAccountingRecord("payroll", { payrollPeriod: "October 2026", status: "Draft" })
		).toMatchObject({
			employees: "0",
			grossPayroll: "0.00",
			deductions: "0.00",
			netPayroll: "0.00",
		})
	})

	it.each(["employee", "period"])("requires time-sheet %s", field => {
		expect(() => parseAccountingRecord("time-sheets", { ...timeSheet, [field]: " " })).toThrow(
			`${field} is required`
		)
	})

	it.each(["-1", "NaN", "Infinity", "1e5", "1.12345"])(
		"rejects invalid or negative time-sheet hours %s",
		value => {
			expect(() =>
				parseAccountingRecord("time-sheets", { ...timeSheet, regularHours: value })
			).toThrow("Regular Hours")
			expect(() =>
				parseAccountingRecord("time-sheets", { ...timeSheet, overtimeHours: value })
			).toThrow("Overtime Hours")
		}
	)

	it.each(["-1", "1.5", "NaN"])("rejects invalid employee counts %s", employees => {
		expect(() => parseAccountingRecord("payroll", { ...payroll, employees })).toThrow(/Employees/)
	})

	it.each(["grossPayroll", "deductions", "netPayroll"])(
		"rejects invalid payroll monetary value for %s",
		field => {
			for (const value of ["-0.01", "Infinity", "1.001", "1e3"])
				expect(() => parseAccountingRecord("payroll", { ...payroll, [field]: value })).toThrow()
		}
	)

	it("rejects inconsistent payroll totals and impossible pay dates", () => {
		expect(() => parseAccountingRecord("payroll", { ...payroll, netPayroll: "15000.50" })).toThrow(
			"must equal Gross Payroll minus Deductions"
		)
		expect(() => parseAccountingRecord("payroll", { ...payroll, payDate: "2026-02-30" })).toThrow(
			"Pay Date must be a valid calendar date"
		)
	})

	it.each([
		["time-sheets", timeSheet],
		["payroll", payroll],
	] as const)("rejects extra fields and unrelated statuses for %s", (module, record) => {
		expect(() =>
			parseAccountingRecord(module, { ...record, companyId: "foreign-company" })
		).toThrow()
		expect(() => parseAccountingRecord(module, { ...record, status: "Scheduled" })).toThrow()
	})

	it("requires meaningful schedule fields and real dates", () => {
		expect(parseAccountingRecord("schedules", schedule).owner).toBe("Accounting team")
		expect(() => parseAccountingRecord("schedules", { ...schedule, owner: " " })).toThrow(
			"owner is required"
		)
		expect(() =>
			parseAccountingRecord("schedules", { ...schedule, dueDate: "2026-02-30" })
		).toThrow("valid calendar date")
		expect(() => parseAccountingRecord("schedules", { ...schedule, status: "Approved" })).toThrow()
		expect(() =>
			parseAccountingRecord("schedules", {
				...schedule,
				scheduleType: "Accounts Receivable Aging Demo",
			})
		).toThrow(/Schedule Type must be one of the supported/)
		expect(parseAccountingRecord("schedules", schedule).scheduleType).toBe("Inventory Listing")
		expect(() =>
			parseAccountingRecord("schedules", { ...schedule, companyId: "another-company" })
		).toThrow()
	})

	it("permits planned recovery exercises without claiming completion", () => {
		const planned = {
			jobNo: "DEMO recovery plan",
			status: "Scheduled",
			notes: "No backup or restore has been performed.",
		}
		expect(parseAccountingRecord("backup-disaster-recovery", planned).status).toBe("Scheduled")
		expect(() =>
			parseAccountingRecord("backup-disaster-recovery", { ...planned, status: "Completed" })
		).toThrow("actual start, completion, and result evidence")
		expect(() =>
			parseAccountingRecord("backup-disaster-recovery", {
				...planned,
				status: "Reviewed",
				started: "2026-10-17 09:00",
				completed: "Pending",
				restoreResult: "Scheduled",
			})
		).toThrow("actual start")
	})

	it("assigns immutable record identity and Manila-year references", () => {
		const first = newAccountingRecord(
			"schedules",
			parseAccountingRecord("schedules", schedule),
			new Date("2026-12-31T16:01:00.000Z")
		)
		const second = newAccountingRecord("schedules", parseAccountingRecord("schedules", schedule))
		expect(first.referenceNo).toMatch(/^SCH-2027-/)
		expect(first.id).not.toBe(second.id)
		expect(first.createdAt).toBe(first.updatedAt)
	})
})
