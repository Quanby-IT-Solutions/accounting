import {
	accountingRecordModule,
	newAccountingRecord,
	parseAccountingRecord,
} from "./accounting-records.model"

describe("persisted supporting accounting records", () => {
	const schedule = {
		scheduleType: "DEMO inventory reconciliation",
		period: "October 2026",
		owner: "Accounting team",
		status: "Scheduled",
		dueDate: "2026-10-31",
		notes: "Demonstration schedule.",
	}

	it("restricts persistence to the two implemented modules", () => {
		expect(accountingRecordModule("schedules")).toBe("schedules")
		expect(accountingRecordModule("backup-disaster-recovery")).toBe("backup-disaster-recovery")
		expect(accountingRecordModule("company-profile")).toBeNull()
		expect(accountingRecordModule("__proto__")).toBeNull()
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
