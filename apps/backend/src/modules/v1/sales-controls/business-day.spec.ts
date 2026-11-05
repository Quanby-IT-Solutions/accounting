import {
	businessDateKey,
	businessTimestamp,
	endOfBusinessDay,
	startOfBusinessDay,
} from "./business-day"

describe("Philippine source day boundaries", () => {
	it("keeps source midnight on its business date in timestamp exports without changing the instant", () => {
		const source = new Date("2024-12-31T16:00:00.000Z")
		expect(businessTimestamp(source)).toBe("2025-01-01T00:00:00.000+08:00")
		expect(new Date(businessTimestamp(source)).getTime()).toBe(source.getTime())
		expect(businessDateKey(source)).toBe("2025-01-01")
	})
	it("includes both ends of the Philippine day and excludes the neighboring instants", () => {
		const start = startOfBusinessDay(new Date("2025-01-01")),
			end = endOfBusinessDay(new Date("2025-01-01"))
		expect(start.toISOString()).toBe("2024-12-31T16:00:00.000Z")
		expect(end.toISOString()).toBe("2025-01-01T15:59:59.999Z")
		expect(businessDateKey(new Date(start.getTime() - 1))).toBe("2024-12-31")
		expect(businessDateKey(new Date(end.getTime() + 1))).toBe("2025-01-02")
	})
})
