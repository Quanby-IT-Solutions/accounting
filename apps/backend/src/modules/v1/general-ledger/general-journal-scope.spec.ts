import { PgDialect } from "drizzle-orm/pg-core"
import { DatabaseSync } from "node:sqlite"

import { generalJournalScope } from "./general-journal-scope"

// This predicate uses standard SQL. Execute its compiled SQL against isolated
// in-memory rows, including NULLs and correlated subqueries, without any app DB.
function fixture() {
	const db = new DatabaseSync(":memory:")
	db.exec(`
		create table gl_journal_entries (
			id integer primary key, company_id text, source_module text,
			source_document_type text, reversed_entry_id integer, is_manual integer,
			source_document_id text
		);
		create table looseleaf_source_documents (
			id integer primary key, company_id text, canonical_journal_entry_id integer,
			journal_kind text, posting_status text
		);
	`)
	const entry = (
		id: number,
		module: string | null = null,
		type: string | null = null,
		reversed: number | null = null,
		company = "company-a",
		manual = true,
		sourceId: string | null = null
	) =>
		db
			.prepare("insert into gl_journal_entries values (?, ?, ?, ?, ?, ?, ?)")
			.run(id, company, module, type, reversed, Number(manual), sourceId)
	const book = (id: number, kind: string, company = "company-a", status = "posted") =>
		db
			.prepare("insert into looseleaf_source_documents values (?, ?, ?, ?, ?)")
			.run(id, company, id, kind, status)
	const query = new PgDialect().sqlToQuery(generalJournalScope())
	const bindings = Object.fromEntries(query.params.map((value, index) => [`$${index + 1}`, value]))
	const ids = () =>
		db
			.prepare(
				`select id from gl_journal_entries where company_id = $company and (${query.sql}) order by id`
			)
			.all({ $company: "company-a", ...bindings })
			.map(row => Number(row.id))
	return { db, entry, book, ids }
}

describe("positive manual General Journal classification", () => {
	it("keeps historical source-free manual entries and exact manual-GJ identities", () => {
		const f = fixture()
		try {
			f.entry(1)
			f.entry(2, "  ", "", null, "company-a", true, " ")
			f.entry(3, "manual", "manual-journal", null, "company-a", true, "reviewed-batch")
			f.entry(4, "general-journal", "manual-journal")
			expect(f.ids()).toEqual([1, 2, 3, 4])
		} finally {
			f.db.close()
		}
	})

	it("excludes automatic, opening, arbitrary-source and partially sourced records", () => {
		const f = fixture()
		try {
			f.entry(1, null, null, null, "company-a", false)
			f.entry(2, "manual", "manual-journal", null, "company-a", false)
			f.entry(3, "general-journal", "manual-journal", null, "company-a", false)
			f.entry(4, "setup", "opening-trial-balance")
			f.entry(5, "adjustments", "accrual")
			f.entry(6, "import", "manual-journal")
			f.entry(7, "general-journal", "manual-adjustment")
			f.entry(8, "general-ledger", "manual-journal")
			f.entry(9, "manual-general", "manual-journal")
			f.entry(10, null, null, null, "company-a", true, "unproven-source")
			f.entry(11, "manual", null)
			f.entry(12, null, "manual-journal")
			f.entry(13, " manual ", "manual-journal")
			expect(f.ids()).toEqual([])
		} finally {
			f.db.close()
		}
	})

	it("excludes all four source-book modules even when manually prepared", () => {
		const f = fixture()
		try {
			for (const [index, module] of [
				"sales-book-journal",
				"cash-receipts-journal",
				"purchases-book-journal",
				"cash-disbursements-journal",
				"manual-sales-book",
				"manual-cash-receipts",
				"manual-purchases-book",
				"manual-cash-disbursements",
			].entries())
				f.entry(index + 1, module)
			expect(f.ids()).toEqual([])
		} finally {
			f.db.close()
		}
	})

	it("excludes transaction postings and historical source identities without a book projection", () => {
		const f = fixture()
		try {
			f.entry(1, "sales-invoice", "sales_invoice", null, "company-a", false)
			f.entry(2, "payments", "sales_payment", null, "company-a", false)
			f.entry(3, "accounts-payable", "ap_supplier_invoice", null, "company-a", false)
			f.entry(4, "accounts-payable-reversal", "ap_voucher_reversal", null, "company-a", false)
			f.entry(5, "accounting-engine", "sales_invoice", null, "company-a", false)
			f.entry(6, "import", "looseleaf-source-document")
			expect(f.ids()).toEqual([])
		} finally {
			f.db.close()
		}
	})

	it("classifies owned book links in every lifecycle state without using another company's rows", () => {
		const f = fixture()
		try {
			const kinds = ["sales_book", "cash_receipts", "purchases_book", "cash_disbursements"]
			const statuses = ["draft", "posted", "reversed", "voided"]
			for (const [index, kind] of kinds.entries()) {
				f.entry(index + 1, "general-journal", "manual-journal")
				f.book(index + 1, kind, "company-a", statuses[index])
			}
			f.entry(5)
			f.book(5, "sales_book", "company-b")
			f.entry(6, "sales-book-journal", null, null, "company-b")
			expect(f.ids()).toEqual([5])
		} finally {
			f.db.close()
		}
	})

	it("accepts reversals only for an eligible original owned by the same company", () => {
		const f = fixture()
		try {
			f.entry(1, "sales-book-journal")
			f.entry(2, "general-journal", "manual-journal")
			f.book(2, "cash_disbursements")
			f.entry(3, "general-ledger", "manual-journal-reversal", 1)
			f.entry(4, "general-ledger", "manual-journal-reversal", 2)
			f.entry(5)
			f.entry(6, "general-ledger", "manual-journal-reversal", 5)
			f.entry(7, "general-journal", "manual-journal", null, "company-b")
			f.entry(8, "general-ledger", "manual-journal-reversal", 7)
			f.entry(9, "general-ledger", "manual-journal-reversal", 999)
			f.entry(10, null, null, null, "company-a", false)
			f.entry(11, "general-ledger", "manual-journal-reversal", 10)
			f.entry(12, "adjustments", "accrual")
			f.entry(13, "general-ledger", "manual-journal-reversal", 12)
			f.entry(14, "general-journal", "manual-journal")
			f.entry(15, "general-ledger", "manual-journal-reversal", 14)
			f.entry(16, "manual", "manual-journal")
			f.entry(17, "general-ledger", "manual-journal-reversal", 16)
			expect(f.ids()).toEqual([5, 6, 14, 15, 16, 17])
		} finally {
			f.db.close()
		}
	})

	it("rejects book-linked reversals, non-manual reversals and reversal chains", () => {
		const f = fixture()
		try {
			f.entry(1)
			f.entry(2, "general-ledger", "manual-journal-reversal", 1)
			f.book(2, "cash_receipts", "company-a", "draft")
			f.entry(3, "general-ledger", "manual-journal-reversal", 1, "company-a", false)
			f.entry(4, "general-journal", "manual-journal", 1)
			f.entry(5, null, null, 1)
			f.entry(6, "general-ledger", "manual-journal-reversal", 2)
			f.entry(7, "general-ledger", "manual-journal-reversal", null)
			f.entry(8, "general-ledger", "manual-journal-reversal", 1)
			f.book(8, "sales_book", "company-b")
			expect(f.ids()).toEqual([1, 8])
		} finally {
			f.db.close()
		}
	})
})
