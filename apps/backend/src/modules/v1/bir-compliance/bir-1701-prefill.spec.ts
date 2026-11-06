import { BadRequestException } from "@nestjs/common"
import { PgDialect } from "drizzle-orm/pg-core"

import {
	annual1701Year,
	loadAnnual1701Ledger,
	reviewAnnual1701Ledger,
	wholePesoBookIncome,
	type Bir1701LedgerRow,
} from "./bir-1701-prefill"
import { validatePersistedBirData } from "./bir-compliance.form-validation"

const now = new Date("2026-11-06T00:00:00Z")
const base: Bir1701LedgerRow = {
	entryId: 1,
	entryDate: "2025-06-01 00:00:00",
	referenceNo: "JE-1",
	sourceModule: "sales-invoice",
	sourceDocumentType: "sales_invoice",
	sourceDocumentId: "11",
	lineId: 1,
	accountCode: "1100",
	accountName: "Receivables",
	accountType: "asset",
	debit: "100.50",
	credit: "0.00",
}
const income: Bir1701LedgerRow = {
	...base,
	lineId: 2,
	accountCode: "CUSTOM-INCOME",
	accountName: "Recorded income",
	accountType: "income",
	debit: "0.00",
	credit: "100.50",
}
const review = (rows = [base, income]) =>
	reviewAnnual1701Ledger("company-a", "2025-01-01", "2025-12-31", rows, now)

describe("1701 partial annual book prefill", () => {
	it.each([
		["2025-01-01", "2025-12-31", 2025],
		["2024-01-01", "2024-12-31", 2024],
	])("accepts a complete calendar year %s to %s", (start, end, year) => {
		expect(annual1701Year(start, end)).toBe(year)
	})
	it.each([
		["2017-01-01", "2017-12-31"],
		["2025-02-30", "2025-12-31"],
		["2025-02-01", "2026-01-31"],
		["2025-01-01", "2025-03-31"],
		["2025-01-01", "2026-12-31"],
	])("rejects invalid, short or fiscal periods %s to %s", (start, end) => {
		expect(() => annual1701Year(start, end)).toThrow(BadRequestException)
	})
	it("retains exact cents in provenance and rounds only the form's signed income value", () => {
		const source = review()
		expect(source).toMatchObject({
			status: "available",
			bookRevenue: "100.50",
			bookNetIncome: "100.50",
			entryCount: 1,
			lineCount: 2,
		})
		expect(wholePesoBookIncome(source)).toBe("101")
		const expense = review([
			{ ...base, accountType: "expense" },
			{ ...income, accountType: "asset" },
		])
		expect(expense.bookNetIncome).toBe("-100.50")
		expect(wholePesoBookIncome(expense)).toBe("-101")
	})
	it("allows full metadata with exact cents alongside rounded income through the persisted-form validator", () => {
		const sourceReview = review()
		expect(() =>
			validatePersistedBirData("1701", {
				year: "2025",
				taxpayerReconciliation: { netIncomePerBooks: wholePesoBookIncome(sourceReview) },
				systemPrefill: { sourceReview, appliedAt: now.toISOString() },
			})
		).not.toThrow()
	})
	it("bounds large account review details while retaining every line in financial totals and the source hash", () => {
		const rows = Array.from({ length: 600 }, (_, index) => [
			{ ...base, entryId: index + 1, lineId: index * 2 + 1 },
			{
				...income,
				entryId: index + 1,
				lineId: index * 2 + 2,
				accountCode: `INCOME-${index}`,
				accountName: `Recorded ${"name".repeat(1000)}`,
			},
		]).flat()
		const sourceReview = review(rows)
		expect(sourceReview).toMatchObject({
			status: "available",
			entryCount: 600,
			lineCount: 1200,
			bookRevenue: "60300.00",
			bookNetIncome: "60300.00",
		})
		expect(sourceReview.accountTotals).toHaveLength(100)
		expect(sourceReview.warnings.join(" ")).toMatch(/501 additional accounts are omitted/)
		expect(sourceReview.warnings.join(" ")).toMatch(/shortened for display/)
		expect(() =>
			validatePersistedBirData("1701", {
				taxpayerReconciliation: { netIncomePerBooks: wholePesoBookIncome(sourceReview) },
				systemPrefill: { sourceReview },
			})
		).not.toThrow()
		const changed = [...rows]
		changed[changed.length - 1] = {
			...changed[changed.length - 1]!,
			sourceDocumentId: "changed omitted source",
		}
		expect(review(changed).sourceHash).not.toBe(sourceReview.sourceHash)
	})
	it("bounds hundreds of source problems without making partial drafts unsaveable or claiming verified income", () => {
		const rows = Array.from({ length: 600 }, (_, index) => [
			{
				...base,
				entryId: index + 1,
				lineId: index * 2 + 1,
				referenceNo: "Long recorded reference".repeat(1000),
			},
			{ ...income, entryId: index + 1, lineId: index * 2 + 2, credit: "99.00" },
		]).flat()
		const sourceReview = review(rows)
		expect(sourceReview).toMatchObject({ status: "blocked", entryCount: 600, lineCount: 1200 })
		expect(sourceReview.warnings).toHaveLength(50)
		expect(sourceReview.warnings.at(-1)).toMatch(/additional review warnings are omitted/)
		expect(() =>
			validatePersistedBirData("1701", { systemPrefill: { sourceReview } })
		).not.toThrow()
	})
	it("does not treat an empty ledger or asset-only collections as a verified nil return", () => {
		for (const rows of [[], [base, { ...income, accountType: "asset" }]]) {
			const source = review(rows)
			expect(source.status).toBe("empty")
			expect(source.warnings.join(" ")).toMatch(/not a verified nil return/)
		}
	})
	it.each([
		[{ ...base, accountName: null }, income],
		[{ ...base, debit: "NaN" }, income],
		[{ ...base, debit: "-100.50" }, income],
		[{ ...base, credit: "1.00" }, income],
		[{ ...base, debit: "99.00" }, income],
		[{ ...base, lineId: null }],
	])("blocks incomplete, unmapped, invalid or unbalanced annual books", (...rows) => {
		const source = review(rows)
		expect(source.status).toBe("blocked")
		expect(source.accountTotals).toEqual([])
		expect(source.bookNetIncome).toBe("0.00")
		expect(source.warnings.length).toBeGreaterThan(1)
	})
	it("warns about the current unfinished year without claiming complete annual coverage", () => {
		const source = reviewAnnual1701Ledger("company-a", "2026-01-01", "2026-12-31", [], now)
		expect(source.warnings.join(" ")).toMatch(/year is not yet complete/)
	})
	it("does not infer personal facts, 8% election, sales, deductions or credits", () => {
		const unresolved = review().unresolvedFields.map(field => field.field)
		expect(unresolved).toEqual(
			expect.arrayContaining([
				"taxpayerType",
				"taxpayerLastName",
				"dateOfBirth",
				"civilStatus",
				"taxpayerTaxRate",
				"taxpayerGraduated",
				"taxpayerOrdinaryDeductions",
				"taxpayerCredits",
				"spouse",
			])
		)
	})
	it("hashes the company, period and recorded financial facts, independently of generation time", () => {
		const source = review()
		expect(
			reviewAnnual1701Ledger(
				"company-a",
				"2025-01-01",
				"2025-12-31",
				[base, income],
				new Date("2026-11-07T00:00:00Z")
			).sourceHash
		).toBe(source.sourceHash)
		expect(
			reviewAnnual1701Ledger("company-b", "2025-01-01", "2025-12-31", [base, income], now)
				.sourceHash
		).not.toBe(source.sourceHash)
		expect(review([base, { ...income, accountName: "Changed mapping" }]).sourceHash).not.toBe(
			source.sourceHash
		)
	})
	it("queries only company-owned posted/reversed annual GL lines with Manila boundaries and no active-account filter", async () => {
		const execute = jest.fn().mockResolvedValue({ rows: [base, income] })
		await loadAnnual1701Ledger({ execute } as never, "company-a", "2025-01-01", "2025-12-31")
		const query = new PgDialect().sqlToQuery(execute.mock.calls[0]![0])
		expect(query.params).toEqual(["company-a", "2025-01-01", "2025-12-31"])
		expect(query.sql).toContain("a.company_id=e.company_id")
		expect(query.sql).toContain("e.status IN ('Posted','Reversed')")
		expect(query.sql).toContain("interval '8 hours'")
		expect(query.sql).not.toContain("is_active")
		expect(query.sql).not.toContain("sales_payments")
		expect(query.sql).not.toContain("looseleaf_source_documents")
	})
})
