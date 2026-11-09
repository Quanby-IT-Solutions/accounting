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
			source_document_type text, reversed_entry_id integer, is_manual integer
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
		manual = true
	) =>
		db
			.prepare("insert into gl_journal_entries values (?, ?, ?, ?, ?, ?)")
			.run(id, company, module, type, reversed, Number(manual))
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

describe("independent General Journal classification", () => {
	it("keeps source-free manual and opening entries, adjustments, and their manual reversals", () => {
		const f = fixture()
		try {
			f.entry(1)
			f.entry(2, null, null, null, "company-a", false)
			f.entry(3, "adjustments", "accrual")
			f.entry(4, "general-ledger", "manual-journal-reversal", 3)
			f.entry(5, "manual", "manual-journal")
			expect(f.ids()).toEqual([1, 2, 3, 4, 5])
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
			for (const [index, kind] of kinds.entries()) {
				f.entry(index + 1, "legacy-import")
				f.book(index + 1, kind, "company-a", index % 2 ? "draft" : "posted")
			}
			f.entry(5)
			f.book(5, "sales_book", "company-b")
			f.entry(6, "sales-book-journal", null, null, "company-b")
			expect(f.ids()).toEqual([5])
		} finally {
			f.db.close()
		}
	})

	it("keeps reversals with their original book despite a general-ledger reversal source label", () => {
		const f = fixture()
		try {
			f.entry(1, "sales-book-journal")
			f.entry(2, "legacy-import")
			f.book(2, "cash_disbursements")
			f.entry(3, "general-ledger", "manual-journal-reversal", 1)
			f.entry(4, "general-ledger", "manual-journal-reversal", 2)
			f.entry(5)
			f.entry(6, "general-ledger", "manual-journal-reversal", 5)
			f.entry(7, "sales-book-journal", null, null, "company-b")
			f.entry(8, "general-ledger", "manual-journal-reversal", 7)
			expect(f.ids()).toEqual([5, 6, 8])
		} finally {
			f.db.close()
		}
	})
})
