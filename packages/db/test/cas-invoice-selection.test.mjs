import assert from "node:assert/strict"
import { test } from "node:test"

import { CAS_INVOICE_SOURCE_TABLES, selectCasInvoiceTables } from "../dist/cas-invoice-selection.js"

const table = (columns, rows) => ({ columns, rows })
function fixture(invoices = [["1", "client-a", "10", "paid", "100", "20", null, null]]) {
	return new Map([
		[
			"sales_invoice",
			table(
				[
					"id",
					"company_id",
					"branch_id",
					"status",
					"canonical_journal_entry_id",
					"customer_id",
					"terminal_id",
					"z_reading_id",
				],
				invoices
			),
		],
		[
			"companies",
			table(
				["id", "legal_name"],
				[
					["client-a", "Seller A"],
					["client-b", "Seller B"],
					["unused", "Unrelated Seller"],
				]
			),
		],
		[
			"branches",
			table(
				["id", "company_id", "code"],
				[
					["10", "client-a", "HO"],
					["11", "client-b", "HO"],
				]
			),
		],
		[
			"customers",
			table(
				["id", "company_id"],
				[
					["20", "client-a"],
					["21", "client-b"],
				]
			),
		],
		[
			"users",
			table(
				["id", "company_id"],
				[
					["archival-cashier", "client-a"],
					["other-cashier", "unused"],
				]
			),
		],
		[
			"gl_journal_entries",
			table(
				["id", "company_id", "reversed_entry_id", "currency_code", "terminal_id"],
				[
					["100", "client-a", "101", "PHP", null],
					["101", "client-a", null, "PHP", null],
					["200", "client-b", null, "USD", null],
				]
			),
		],
		[
			"accounts",
			table(["user_id", "password"], [["archival-cashier", "never-import-credentials"]]),
		],
		["sessions", table(["id"], [["never-import-session"]])],
		["eis_submissions", table(["id"], [["never-dispatch"]])],
		["buyer_invoice_links", table(["id"], [["never-resurrect-public-access"]])],
	])
}
const count = (result, name) => result.tables.get(name)?.rows.length ?? 0

test("does not attach another selected client's canonical journal to an invoice", () => {
	const source = fixture([
		["1", "client-a", "10", "paid", "100", "20", null, null],
		["2", "client-b", "11", "paid", "200", "21", null, null],
	])
	source.get("gl_journal_entries").rows[0][1] = "client-b"
	assert.throws(() => selectCasInvoiceTables(source), /JOURNAL_COMPANY_MISMATCH/)
})

test("keeps each invoice in its original company and excludes unrelated CAS/authentication data", () => {
	const source = fixture([
		["1", "client-a", "10", "paid", "100", "20", null, null],
		["2", "client-b", "11", "draft", null, "21", null, null],
	])
	source.set(
		"receipt_templates",
		table(
			["company_id", "template"],
			[
				["client-a", "a"],
				["client-b", "b"],
				["unused", "never"],
			]
		)
	)
	const before = JSON.stringify([...source])
	const result = selectCasInvoiceTables(source)
	assert.deepEqual(result.companyIds, ["client-a", "client-b"])
	assert.equal(count(result, "companies"), 2)
	assert.equal(count(result, "sales_invoice"), 2)
	assert.equal(count(result, "receipt_templates"), 2)
	assert.equal(count(result, "users"), 2)
	assert.equal(JSON.stringify([...source]), before)
	assert.equal(result.tables.get("sales_invoice").rows[0], source.get("sales_invoice").rows[0])
	for (const excluded of [
		"accounts",
		"sessions",
		"eis_submissions",
		"buyer_invoice_links",
		"gam_page_collections",
		"purchase_invoice",
	]) {
		assert.equal(result.tables.has(excluded), false)
		assert.equal(CAS_INVOICE_SOURCE_TABLES.includes(excluded), false)
	}
})

test("closes original canonical journal, reversal, account and sales-book evidence without unrelated journals", () => {
	const source = fixture()
	source.set(
		"gl_journal_entry_lines",
		table(
			["entry_id", "account_id"],
			[
				["100", "5"],
				["101", "6"],
				["200", "7"],
			]
		)
	)
	source.set(
		"journal_batches",
		table(
			["id", "journal_entry_id"],
			[
				["b1", "100"],
				["b2", "101"],
				["b3", "200"],
			]
		)
	)
	source.set(
		"journal_batch_lines",
		table(
			["batch_id", "account_id"],
			[
				["b1", "5"],
				["b2", "6"],
				["b3", "7"],
			]
		)
	)
	source.set("journal_batch_audit_events", table(["batch_id"], [["b1"], ["b2"], ["b3"]]))
	source.set(
		"looseleaf_source_documents",
		table(["canonical_journal_entry_id"], [["100"], ["101"], ["200"]])
	)
	source.set("finance_chart_accounts", table(["id"], [["5"], ["6"], ["7"]]))
	source.set("gl_currencies", table(["currency_code"], [["PHP"], ["USD"]]))
	const result = selectCasInvoiceTables(source)
	for (const name of [
		"gl_journal_entries",
		"gl_journal_entry_lines",
		"journal_batches",
		"journal_batch_lines",
		"journal_batch_audit_events",
		"looseleaf_source_documents",
		"finance_chart_accounts",
	])
		assert.equal(count(result, name), 2, name)
	assert.equal(count(result, "gl_currencies"), 1)
})

test("keeps saved snapshots, PDF checkpoint input and repair identities unchanged", () => {
	const source = fixture()
	const snapshot =
		'{"receipt":{"branchId":"00000","companyId":"client-a"},"qrRendition":{"sourceSnapshotSha256":"original"}}'
	source.set(
		"transaction_documents",
		table(
			["id", "invoice_id", "company_id", "snapshot", "pdf_bytes"],
			[
				["doc-a", "1", "client-a", snapshot, "\\x255044462d"],
				["unrelated-doc", "999", "unused", "{}", null],
			]
		)
	)
	source.set(
		"transaction_document_repairs",
		table(
			["document_id", "storage_key"],
			[
				["doc-a", "original-pdf-key"],
				["unrelated-doc", "never"],
			]
		)
	)
	const result = selectCasInvoiceTables(source)
	assert.deepEqual(result.tables.get("transaction_documents").rows, [
		source.get("transaction_documents").rows[0],
	])
	assert.equal(result.tables.get("transaction_documents").rows[0][3], snapshot)
	assert.deepEqual(result.tables.get("transaction_document_repairs").rows, [
		["doc-a", "original-pdf-key"],
	])
})

test("reports source gaps without inventing journal entries or a branch", () => {
	const source = fixture([
		["1", "client-a", null, "paid", null, "20", null, null],
		["2", "client-a", "10", "draft", null, "20", null, null],
		["3", "client-a", "10", "voided", null, "20", null, null],
	])
	const result = selectCasInvoiceTables(source)
	assert.deepEqual(result.issues, [
		{ code: "INVOICE_BRANCH_UNASSIGNED", count: 1, invoiceIds: [1] },
		{ code: "LEGACY_INVOICE_WITHOUT_CANONICAL_JOURNAL", count: 1, invoiceIds: [1] },
	])
	assert.equal(count(result, "gl_journal_entries"), 0)
	assert.equal(result.tables.get("sales_invoice").rows[0][2], null)
})

test("reports a missing referenced journal as unresolved existing evidence", () => {
	const source = fixture()
	source.get("gl_journal_entries").rows = []
	const result = selectCasInvoiceTables(source)
	assert.deepEqual(result.issues, [{ code: "REFERENCED_CANONICAL_JOURNAL_MISSING", count: 1 }])
	assert.equal(result.tables.get("sales_invoice").rows[0][4], "100")
})

test("rejects invoices with unknown seller ownership or missing required source columns", () => {
	const source = fixture()
	source.get("companies").rows = []
	assert.throws(() => selectCasInvoiceTables(source), /INVOICE_COMPANY_MISSING/)
	const malformed = fixture()
	malformed.get("sales_invoice").columns[1] = "invented"
	assert.throws(
		() => selectCasInvoiceTables(malformed),
		/MISSING_SOURCE_COLUMN: sales_invoice.company_id/
	)
})

test("rejects cross-client branch, customer, line tax/product and saved-document dependencies", () => {
	for (const target of ["branches", "customers"]) {
		const source = fixture()
		source.get(target).rows[0][1] = "client-b"
		assert.throws(() => selectCasInvoiceTables(source), /INVOICE_DEPENDENCY_COMPANY_MISMATCH/)
	}
	for (const [name, column] of [
		["products_services", "product_service_id"],
		["tax_configurations", "tax_config_id"],
	]) {
		const source = fixture()
		source.set("sales_invoice_line", table(["sales_invoice_id", column], [["1", "777"]]))
		source.set(name, table(["id", "company_id"], [["777", "client-b"]]))
		assert.throws(() => selectCasInvoiceTables(source), /INVOICE_DEPENDENCY_COMPANY_MISMATCH/)
	}
	const source = fixture()
	source.set(
		"transaction_documents",
		table(["id", "invoice_id", "company_id"], [["doc", "1", "client-b"]])
	)
	assert.throws(() => selectCasInvoiceTables(source), /DOCUMENT_COMPANY_MISMATCH/)
})

test("includes only referenced terminals and retained close-reading evidence", () => {
	const source = fixture([["1", "client-a", "10", "paid", "100", "20", "50", "70"]])
	source.set(
		"z_readings",
		table(
			["id", "terminal_id"],
			[
				["70", "51"],
				["71", "52"],
			]
		)
	)
	source.set("pos_terminals", table(["id"], [["50"], ["51"], ["52"]]))
	source.set("receipt_sequences", table(["terminal_id"], [["50"], ["51"], ["52"]]))
	const result = selectCasInvoiceTables(source)
	assert.equal(count(result, "z_readings"), 1)
	assert.deepEqual(result.tables.get("pos_terminals").rows, [["50"], ["51"]])
	assert.equal(count(result, "receipt_sequences"), 2)
})
