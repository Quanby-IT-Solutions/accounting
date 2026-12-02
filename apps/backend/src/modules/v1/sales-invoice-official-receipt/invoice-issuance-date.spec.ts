import { assertBenefitIssuanceDate, invoiceDateAtBoundary } from "./invoice-issuance-date"

describe("invoice date sources", () => {
	it.each(["1900-01-01", "2099-12-31"])(
		"ignores the electronic client date %s and uses the server's Philippine calendar day",
		originalDate => {
			const now = new Date("2026-12-01T16:00:00.125Z")
			const date = invoiceDateAtBoundary("electronic", originalDate, now)
			expect(date).toEqual({
				transactionDate: new Date("2026-12-02T00:00:00Z"),
				businessDate: "2026-12-02",
			})
		}
	)

	it.each(["manual", "historical"] as const)(
		"preserves a %s original business day independently of server receipt time",
		source => {
			expect(invoiceDateAtBoundary(source, "2026-11-28", new Date("2026-12-02T06:00:00Z"))).toEqual(
				{
					transactionDate: new Date("2026-11-28T00:00:00Z"),
					businessDate: "2026-11-28",
				}
			)
		}
	)

	it.each(["manual", "historical"] as const)(
		"rejects invalid or future %s original dates instead of replacing them with today",
		source => {
			const now = new Date("2026-12-02T06:00:00Z")
			expect(() => invoiceDateAtBoundary(source, "2026-02-30", now)).toThrow("calendar date")
			expect(() => invoiceDateAtBoundary(source, "2026-12-03", now)).toThrow("future")
		}
	)

	it("checks benefit evidence against Philippine days across the UTC date boundary", () => {
		expect(() =>
			assertBenefitIssuanceDate(
				new Date("2026-12-01T23:30:00Z"),
				new Date("2026-12-02T01:00:00Z"),
				true
			)
		).not.toThrow()
		expect(() =>
			assertBenefitIssuanceDate(
				new Date("2026-12-01T15:59:59Z"),
				new Date("2026-12-01T16:00:00Z"),
				true
			)
		).toThrow("Reverify")
	})
})
