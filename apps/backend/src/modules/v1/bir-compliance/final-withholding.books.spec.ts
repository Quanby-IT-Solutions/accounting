import { PgDialect } from "drizzle-orm/pg-core"

import {
	assertFwtBooksReady,
	loadFwtBooks,
	reconcileFwtBooks,
	type FwtBookJournal,
} from "./final-withholding.books"

type BookRow = Parameters<typeof reconcileFwtBooks>[4][number]
function journal(
	id: number,
	change: Partial<FwtBookJournal["entry"]> = {},
	lineChange: Partial<FwtBookJournal["line"]> = {}
): FwtBookJournal {
	return {
		entry: {
			id,
			companyId: "company-a",
			status: "Posted",
			entryDate: new Date("2026-09-30T16:00:00Z"),
			branchId: 1,
			referenceNo: `J-${id}`,
			sourceModule: "general-journal",
			sourceDocumentType: "manual-journal",
			sourceDocumentId: String(id),
			isManual: true,
			...change,
		} as FwtBookJournal["entry"],
		line: {
			id,
			entryId: id,
			accountId: 21,
			debitAmount: "0.00",
			creditAmount: "100.00",
			...lineChange,
		} as FwtBookJournal["line"],
	}
}
function book(
	j: FwtBookJournal,
	kind: BookRow["document"]["journalKind"],
	change: Partial<BookRow["document"]> = {}
): BookRow {
	return {
		entry: j.entry,
		document: {
			id: j.entry.id,
			companyId: "company-a",
			canonicalJournalEntryId: j.entry.id,
			postingStatus: "posted",
			branchId: 1,
			documentDate: j.entry.entryDate,
			journalKind: kind,
			referenceNo: `BOOK-${j.entry.id}`,
			sourceModule: "source",
			sourceRecordId: String(j.entry.id),
			...change,
		} as BookRow["document"],
	}
}
const review = (journals: FwtBookJournal[], books: BookRow[] = []) =>
	reconcileFwtBooks("company-a", "2026-10-01", "2026-10-31", journals, books, new Set([21]))

describe("FWT reconciliation across six Books pages (no database)", () => {
	it("counts each liability once in the consolidated ledger and retains all five source books", () => {
		const journals = [1, 2, 3, 4, 5].map(id => journal(id))
		const books = ["sales_book", "purchases_book", "cash_receipts", "cash_disbursements"].map(
			(kind, i) => book(journals[i]!, kind as BookRow["document"]["journalKind"])
		)
		const result = review([...journals, journals[0]!], books)
		expect(result.journals).toHaveLength(5)
		expect(result.review.coverage).toHaveLength(6)
		expect(result.review.coverage.slice(0, 5).map(c => c.liabilityCredit)).toEqual(
			Array(5).fill("100.00")
		)
		expect(result.review.coverage[5]).toMatchObject({ entries: 5, liabilityCredit: "500.00" })
		expect(result.review.provenance.map(p => p.bookRecordId)).toEqual([1, 2, 3, 4, null])
		expect(() => assertFwtBooksReady(result.review)).not.toThrow()
	})
	it("retains ledger-only postings without requiring a special-book duplicate", () => {
		const result = review([journal(1, { isManual: false, sourceModule: "other" })])
		expect(result.review.provenance[0]?.book).toBe("General Ledger")
		expect(result.review.coverage[5]?.liabilityCredit).toBe("100.00")
	})
	it("does not turn VAT, customer tax credits or AP settlement amounts into final tax", () => {
		const result = review([journal(1, {}, { accountId: 99, creditAmount: "50000.00" })])
		expect(result.review.coverage[5]).toMatchObject({ entries: 1, liabilityCredit: "0.00" })
		expect(result.review.provenance).toEqual([])
	})
	it.each(["sales_book", "purchases_book", "cash_receipts", "cash_disbursements"] as const)(
		"blocks a %s row missing its canonical posting",
		kind => {
			const result = review(
				[],
				[{ ...book(journal(1), kind, { canonicalJournalEntryId: null }), entry: null }]
			)
			expect(() => assertFwtBooksReady(result.review)).toThrow("reconcile its link")
		}
	)
	it("rejects foreign-company links, draft journals, missing lines and branch/date mismatches", () => {
		for (const entryChange of [
			{ companyId: "company-b" },
			{ status: "Draft" },
			{ branchId: 2 },
			{ entryDate: new Date("2026-11-01T00:00:00+08:00") },
		]) {
			const j = journal(1)
			const b = book(j, "purchases_book")
			b.entry = { ...j.entry, ...entryChange }
			expect(() => assertFwtBooksReady(review([], [b]).review)).toThrow()
		}
		expect(() => assertFwtBooksReady(review([], [book(journal(1), "sales_book")]).review)).toThrow(
			"no posted journal lines"
		)
	})
	it("uses Philippine boundaries and ignores drafts and other companies", () => {
		const result = review([
			journal(1),
			journal(2, { entryDate: new Date("2026-10-31T15:59:59Z") }),
			journal(3, { entryDate: new Date("2026-10-31T16:00:00Z") }),
			journal(4, { companyId: "company-b" }),
			journal(5, { status: "Draft" }),
			journal(6, { entryDate: new Date("2026-09-30T15:59:59Z") }),
		])
		expect(result.journals.map(j => j.line.id)).toEqual([1, 2])
	})
	it("keeps original and reversal ledger movements for the form's period-specific reversal checks", () => {
		const result = review([
			journal(1, { status: "Reversed" }),
			journal(2, { reversedEntryId: 1 }, { debitAmount: "100.00", creditAmount: "0.00" }),
		])
		expect(result.review.coverage[5]).toMatchObject({
			liabilityDebit: "100.00",
			liabilityCredit: "100.00",
		})
		expect(result.journals).toHaveLength(2)
	})
	it("loads unpaginated owned journals and book links without restricting journal origin or executing SQL", async () => {
		const conditions: unknown[] = []
		const chain = {
			from: jest.fn(),
			innerJoin: jest.fn(),
			leftJoin: jest.fn(),
			where: jest.fn(),
			orderBy: jest.fn().mockResolvedValue([]),
		}
		for (const method of ["from", "innerJoin", "leftJoin"] as const)
			chain[method].mockReturnValue(chain)
		chain.where.mockImplementation(condition => {
			conditions.push(condition)
			return chain
		})
		const db = { select: jest.fn().mockReturnValue(chain) }
		await loadFwtBooks(db as never, "company-a", "2026-10-01", "2026-10-31", new Set([21]))
		const queries = conditions.map(c => new PgDialect().sqlToQuery(c as never))
		expect(queries[0]!.params).toContain("company-a")
		expect(queries[0]!.params).toEqual(
			expect.arrayContaining([
				"Posted",
				"Reversed",
				"2026-09-30T16:00:00.000Z",
				"2026-10-31T16:00:00.000Z",
			])
		)
		expect(queries[0]!.sql).not.toMatch(/source_module|is_manual|limit/)
		expect(queries[1]!.sql).toContain("document_date")
		expect(queries[1]!.sql).toContain("entry_date")
	})
})
