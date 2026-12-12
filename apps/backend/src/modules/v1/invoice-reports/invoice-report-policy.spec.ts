import { reportCount, validateInvoiceReportInput } from "./invoice-report-policy"

it.each([
	{ from: "2026-02-30", to: "2026-03-01" },
	{ from: "2026-12-02", to: "2026-12-01" },
	{ from: "2025-01-01", to: "2026-01-02" },
	{ from: "0000-01-01", to: "0000-01-02" },
	{ from: "2026-12-01T00:00:00Z", to: "2026-12-02" },
])("rejects invalid, reversed or overlong ranges %j", input => {
	expect(() => validateInvoiceReportInput(input)).toThrow("real calendar dates")
})

it("accepts a leap day and an inclusive 366-day maximum", () => {
	expect(
		validateInvoiceReportInput({ from: "2024-01-01", to: "2024-12-31", search: "  Buyer  " })
	).toMatchObject({ search: "Buyer" })
	expect(() => validateInvoiceReportInput({ from: "2024-02-29", to: "2024-02-29" })).not.toThrow()
})

it.each([
	{ branchId: -1 },
	{ branchId: 1.1 },
	{ search: "x".repeat(101) },
	{ status: "other" },
	{ deliveryStatus: "delivered" },
	{ ownBillingOnly: "true" },
])("rejects unsupported direct-service filters %j", extra => {
	expect(() =>
		validateInvoiceReportInput({ from: "2026-12-01", to: "2026-12-02", ...extra } as never)
	).toThrow("Invalid invoice report filter")
})

it.each(["9007199254740992", "NaN", "-1", "1.5"])("rejects unsafe counts %s", count => {
	expect(() => reportCount(count)).toThrow("narrower range")
})
