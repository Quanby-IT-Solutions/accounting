import { paymentCode } from "./payment-code"

describe("payment source references", () => {
	it("keeps a historical payment's recorded year when it is displayed later", () => {
		expect(paymentCode(42, new Date("2025-06-01T08:00:00Z"))).toBe("PAY-2025-000042")
	})
	it("uses the same Manila year as its journal period at New Year", () => {
		expect(paymentCode(42, new Date("2026-12-31T16:00:00Z"))).toBe("PAY-2027-000042")
	})
})
