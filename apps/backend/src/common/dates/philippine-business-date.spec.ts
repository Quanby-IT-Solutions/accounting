import { parsePhilippineBusinessDate, philippineDateOnly } from "./philippine-business-date"

describe("source Philippine business dates", () => {
	const now = new Date("2026-11-05T01:00:00Z")
	it("preserves a Philippine calendar day as a deterministic midnight timestamp", () => {
		const date = parsePhilippineBusinessDate("2025-01-02", "Received date", now)
		expect(date.toISOString()).toBe("2025-01-01T16:00:00.000Z")
		expect(philippineDateOnly(date)).toBe("2025-01-02")
	})
	it("allows an explicit future due date only when requested by the caller", () => {
		expect(
			philippineDateOnly(parsePhilippineBusinessDate("2027-01-02", "Due date", now, true))
		).toBe("2027-01-02")
	})
	it.each([
		"",
		"2025-02-29",
		"2025-02-30",
		"2025-13-01",
		"2025-01-00",
		"01/02/2025",
		"2025-01-02T10:00:00Z",
		"2026-11-06",
	])("rejects invalid or future explicit source day %s", value => {
		expect(() => parsePhilippineBusinessDate(value, "Received date", now)).toThrow()
	})
})
