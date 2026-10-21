import { businessDateKey, endOfBusinessDay, startOfBusinessDay } from "./business-day"

describe("Philippine business-day boundaries", () => {
	it("uses the Philippine calendar date at month and year boundaries", () => {
		expect(businessDateKey(new Date("2026-09-30T15:59:59.999Z"))).toBe("2026-09-30")
		expect(businessDateKey(new Date("2026-09-30T16:00:00Z"))).toBe("2026-10-01")
		expect(businessDateKey(new Date("2026-12-31T16:00:00Z"))).toBe("2027-01-01")
	})
	it("uses the same Asia/Manila day for date-only values on every server time zone", () => {
		const input = new Date("2026-05-15")

		expect(startOfBusinessDay(input).toISOString()).toBe("2026-05-14T16:00:00.000Z")
		expect(endOfBusinessDay(input).toISOString()).toBe("2026-05-15T15:59:59.999Z")
	})

	it("keeps sales at the local midnight boundary in the correct daily window", () => {
		const justBeforeMidnight = new Date("2026-05-15T15:59:59.999Z")
		const midnight = new Date("2026-05-15T16:00:00.000Z")

		expect(startOfBusinessDay(justBeforeMidnight).toISOString()).toBe("2026-05-14T16:00:00.000Z")
		expect(startOfBusinessDay(midnight).toISOString()).toBe("2026-05-15T16:00:00.000Z")
	})
})
