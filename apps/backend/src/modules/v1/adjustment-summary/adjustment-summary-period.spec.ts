import { adjustmentCoversIssuedAt, shiftIsoDate } from "./adjustment-summary-period"

const period = ["2026-11-01", "2026-12-31"] as const

describe("summary of adjustments period", () => {
	it("includes an evening UTC issue whose Manila date is the next day", () => {
		expect(adjustmentCoversIssuedAt("2026-11-30T18:14:00.000Z", ...period)).toBe(true)
		expect(adjustmentCoversIssuedAt(new Date("2026-12-31T16:00:00.000Z"), ...period)).toBe(true)
	})

	it("includes a Manila midnight that is still the previous UTC day", () => {
		expect(adjustmentCoversIssuedAt("2026-10-31T16:00:00.000Z", ...period)).toBe(true)
	})

	it("excludes an issue outside both the UTC day and the Manila day", () => {
		expect(adjustmentCoversIssuedAt("2026-10-31T15:59:00.000Z", ...period)).toBe(false)
		expect(adjustmentCoversIssuedAt("2027-01-01T00:00:00.000Z", ...period)).toBe(false)
	})

	it("pads the database day range by one day around the selected period", () => {
		expect(shiftIsoDate("2026-11-01", -1)).toBe("2026-10-31")
		expect(shiftIsoDate("2026-12-31", 1)).toBe("2027-01-01")
	})
})
