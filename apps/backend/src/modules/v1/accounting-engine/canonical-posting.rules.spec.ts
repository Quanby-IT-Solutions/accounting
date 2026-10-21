import { BadRequestException } from "@nestjs/common"

import {
	assertOpenPostingPeriod,
	buildCanonicalSourceKey,
	derivePostingPeriod,
	prepareCanonicalLines,
} from "./canonical-posting.rules"

describe("canonical posting rules", () => {
	it("derives the fiscal period from the source transaction date", () => {
		expect(derivePostingPeriod(new Date("2026-02-15T08:30:00.000Z"))).toEqual({
			fiscalYear: "2026",
			period: "2026-02",
			periodNo: 2,
			label: "February 2026",
		})
	})

	it("keeps Manila midnight receipts in the same book month and fiscal year", () => {
		expect(derivePostingPeriod("2026-09-30T16:30:00Z").period).toBe("2026-10")
		expect(derivePostingPeriod("2026-12-31T16:00:00Z")).toMatchObject({
			fiscalYear: "2027",
			period: "2027-01",
			periodNo: 1,
		})
		expect(() => derivePostingPeriod("not-a-date")).toThrow("valid source transaction date")
	})

	it("normalizes balanced positive lines and removes zero-only lines", () => {
		expect(
			prepareCanonicalLines([
				{ accountCode: " 1100 ", debit: 1120, credit: 0, memo: "Receivable" },
				{ accountCode: "4000", debit: 0, credit: 1000, memo: "Revenue" },
				{ accountCode: "2200", debit: 0, credit: 120, memo: "Output VAT" },
				{ accountCode: "9999", debit: 0, credit: 0, memo: "Ignored" },
			])
		).toEqual({
			lines: [
				{ accountCode: "1100", debit: "1120.00", credit: "0.00", memo: "Receivable" },
				{ accountCode: "4000", debit: "0.00", credit: "1000.00", memo: "Revenue" },
				{ accountCode: "2200", debit: "0.00", credit: "120.00", memo: "Output VAT" },
			],
			totalDebit: "1120.00",
			totalCredit: "1120.00",
		})
	})

	it.each([
		{
			name: "unbalanced lines",
			lines: [
				{ accountCode: "1100", debit: 100, credit: 0 },
				{ accountCode: "4000", debit: 0, credit: 90 },
			],
			message: "debits and credits must balance",
		},
		{
			name: "a line with both sides populated",
			lines: [
				{ accountCode: "1100", debit: 100, credit: 10 },
				{ accountCode: "4000", debit: 0, credit: 90 },
			],
			message: "cannot contain both a debit and a credit",
		},
		{
			name: "negative values",
			lines: [
				{ accountCode: "1100", debit: -100, credit: 0 },
				{ accountCode: "4000", debit: 0, credit: 100 },
			],
			message: "cannot be negative",
		},
	])("rejects $name", ({ lines, message }) => {
		expect(() => prepareCanonicalLines(lines)).toThrow(message)
	})

	it("uses company, module, document type, and record id in its idempotency key", () => {
		expect(
			buildCanonicalSourceKey({
				companyId: "quanby",
				sourceModule: "payments",
				sourceDocumentType: "sales_payment",
				sourceDocumentId: "42",
			})
		).toBe("quanby:payments:sales_payment:42")
	})

	it("blocks a closed accounting period", () => {
		expect(() => assertOpenPostingPeriod("Closed", "2026-02")).toThrow(BadRequestException)
		expect(() => assertOpenPostingPeriod("Closed", "2026-02")).toThrow(
			"Accounting period 2026-02 is closed"
		)
	})
})
