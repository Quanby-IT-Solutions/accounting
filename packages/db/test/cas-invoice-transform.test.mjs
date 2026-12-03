import assert from "node:assert/strict"
import { test } from "node:test"

import { transformCasInvoiceTables } from "../dist/cas-invoice-transform.js"

function table(rows) {
	const columns = [...new Set(rows.flatMap(row => Object.keys(row)))]
	return { columns, rows: rows.map(row => columns.map(column => row[column] ?? null)) }
}
function records(tables, name) {
	const t = tables.get(name)
	return t
		? t.rows.map(row => Object.fromEntries(t.columns.map((column, i) => [column, row[i]])))
		: []
}
const fk = (table, column, referencedTable) => ({
	table,
	columns: [column],
	referencedTable,
	referencedColumns: ["id"],
})
function fixture() {
	const snapshot = '{  "receipt": {"branchId":"2"}, "version":1 }'
	const tables = new Map(
		Object.entries({
			companies: table([
				{
					id: "client",
					legal_name: "Original Seller",
					tin: "123-456-789",
					managing_firm_company_id: "old-firm",
					workspace_type: "accounting_firm",
					software_name: "CAS",
					software_version: "9",
				},
			]),
			branches: table([
				{ id: "2", company_id: "client" },
				{ id: "3", company_id: "client" },
			]),
			chart_of_accounts: table([
				{
					id: "5",
					company_id: "client",
					parent_account_id: null,
					account_code: "4020",
					account_name: "Sales Returns",
					account_type: "contra_income",
					normal_balance: "debit",
					is_posting_account: "t",
					is_system_required: "t",
					is_active: "t",
					status: "active",
					account_notes: null,
					created_at: "2026-01-01 00:00:00",
					updated_at: "2026-01-01 00:00:00",
				},
				{
					id: "6",
					company_id: "client",
					parent_account_id: "5",
					account_code: "4000",
					account_name: "Sales Revenue",
					account_type: "income",
					normal_balance: "credit",
					is_posting_account: "t",
					is_system_required: "t",
					is_active: "t",
					status: "active",
					account_notes: null,
					created_at: "2026-01-01 00:00:00",
					updated_at: "2026-01-01 00:00:00",
				},
			]),
			tax_configurations: table([{ id: "7", company_id: "client", output_vat_account_id: "5" }]),
			products_services: table([{ id: "4", company_id: "client", tax_config_id: "7" }]),
			customers: table([{ id: "9", company_id: "client" }]),
			users: table([
				{
					id: "actor",
					company_id: "client",
					branch_id: "2",
					password: "legacy-secret",
					is_suspended: "f",
				},
				{
					id: "orphan",
					company_id: "not-imported",
					branch_id: "999",
					password: "other-secret",
					is_suspended: "f",
				},
			]),
			sales_invoice: table([
				{
					id: "17",
					company_id: "client",
					branch_id: "2",
					customer_id: "9",
					canonical_journal_entry_id: "40",
					invoice_no: "000017",
					receipt_no: "SI-17",
					document_type: "sales_invoice",
					document_number_key: "17",
					record_origin: "system_issued",
					series_branch_code: "000",
					transaction_date: "2026-12-01 10:20:30.123456",
					net_amount: "1120.00",
					status: "paid",
					amount_paid: "1120.00",
					balance_due: "0.00",
				},
			]),
			sales_invoice_line: table([
				{
					id: "22",
					sales_invoice_id: "17",
					product_service_id: "4",
					tax_config_id: "7",
					quantity: "1.00",
					unit_price: "1120.00",
				},
			]),
			sales_payments: table([
				{
					id: "31",
					sales_invoice_id: "17",
					company_id: null,
					canonical_journal_entry_id: "41",
					amount: "1120.00",
				},
			]),
			sales_returns: table([
				{
					id: "32",
					sales_invoice_id: "17",
					original_journal_entry_id: "40",
					reversal_journal_entry_id: "42",
				},
			]),
			gl_journal_entries: table([
				{
					id: "40",
					company_id: "client",
					branch_id: null,
					source_module: "sales-invoice",
					source_document_id: "17",
					status: "Posted",
				},
				{
					id: "41",
					company_id: "client",
					branch_id: null,
					source_module: "payments",
					source_document_id: "31",
					status: "Posted",
				},
				{
					id: "42",
					company_id: "client",
					branch_id: null,
					source_module: "sales-returns",
					source_document_id: "32",
					status: "Posted",
				},
			]),
			gl_journal_entry_lines: table([
				{
					id: "81",
					entry_id: "40",
					account_id: "10",
					debit_amount: "1120.00",
					credit_amount: "0.00",
				},
				{
					id: "82",
					entry_id: "40",
					account_id: "11",
					debit_amount: "0.00",
					credit_amount: "1120.00",
				},
			]),
			finance_chart_accounts: table([
				{
					id: "10",
					account_code: "4000",
					title: "Old Sales",
					classification: "Revenue",
					normal_balance: "credit",
				},
				{
					id: "11",
					account_code: "4020",
					title: "Old Account",
					classification: "Income",
					normal_balance: "credit",
				},
				{
					id: "12",
					account_code: "1150",
					title: "CWT",
					classification: "Asset",
					normal_balance: "debit",
				},
			]),
			journal_batches: table([
				{ id: "77", company_id: "client", branch_id: null, journal_entry_id: "40" },
			]),
			looseleaf_source_documents: table([
				{ id: "88", company_id: "client", branch_id: null, canonical_journal_entry_id: "40" },
			]),
			transaction_documents: table([
				{
					id: "document-uuid",
					company_id: "client",
					invoice_id: "17",
					snapshot,
					pdf_bytes: "\\x25504446",
					pdf_sha256: "unchanged",
					storage_key: "old/document.pdf",
				},
			]),
		})
	)
	const options = {
		platformCompanyId: "platform",
		serialOffset: 1000,
		foreignKeys: [
			fk("sales_invoice", "branch_id", "branches"),
			fk("sales_invoice", "customer_id", "customers"),
			fk("tax_configurations", "output_vat_account_id", "chart_of_accounts"),
			fk("products_services", "tax_config_id", "tax_configurations"),
			fk("sales_invoice_line", "product_service_id", "products_services"),
			fk("sales_invoice_line", "tax_config_id", "tax_configurations"),
			fk("gl_journal_entries", "branch_id", "branches"),
			fk("gl_journal_entry_lines", "account_id", "finance_chart_accounts"),
		],
		financeAccounts: [
			{
				id: 1,
				account_code: "4000",
				title: "Current Sales",
				classification: "income",
				normal_balance: "credit",
			},
			{
				id: 2,
				account_code: "4020",
				title: "Sales Returns",
				classification: "Income",
				normal_balance: "debit",
			},
		],
	}
	return { tables, options, snapshot }
}

test("maps setup dependencies while preserving original invoice, financial and archive facts", () => {
	const f = fixture(),
		original = JSON.stringify([...f.tables])
	const result = transformCasInvoiceTables(f.tables, f.options)
	assert.equal(JSON.stringify([...f.tables]), original, "source data must not be mutated")
	const invoice = records(result.tables, "sales_invoice")[0]
	assert.deepEqual(invoice, {
		...records(f.tables, "sales_invoice")[0],
		branch_id: "1002",
		customer_id: "1009",
	})
	assert.equal(records(result.tables, "sales_invoice_line")[0].id, "22")
	assert.equal(records(result.tables, "sales_invoice_line")[0].product_service_id, "1004")
	assert.equal(records(result.tables, "chart_of_accounts")[1].parent_account_id, "1005")
	assert.equal(records(result.tables, "chart_of_accounts")[0].account_code, "4020")
	assert.deepEqual(
		records(result.tables, "transaction_documents"),
		records(f.tables, "transaction_documents")
	)
	assert.equal(records(result.tables, "transaction_documents")[0].snapshot, f.snapshot)
})

test("reuses compatible finance codes and isolates incompatible codes without overwriting target accounts", () => {
	const f = fixture(),
		result = transformCasInvoiceTables(f.tables, f.options)
	assert.equal(result.idMaps.finance_chart_accounts["10"], "1")
	assert.equal(result.idMaps.finance_chart_accounts["11"], "1011")
	const accounts = records(result.tables, "finance_chart_accounts")
	assert.equal(accounts.length, 2)
	assert.equal(accounts.find(row => row.id === "1011").account_code, "CAS-4020")
	assert.equal(accounts.find(row => row.id === "1012").account_code, "1150")
	assert.equal(records(result.tables, "gl_journal_entry_lines")[0].account_id, "1")
	assert.equal(records(result.tables, "gl_journal_entry_lines")[1].account_id, "1011")
	assert.equal(f.options.financeAccounts[1].normal_balance, "debit")
	assert.equal(result.changes.financeReused[0].sourceTitle, "Old Sales")
	assert.equal(result.changes.financeAliases[0].targetCode, "CAS-4020")
})

test("retains original seller identity, suspends archival users and clears dangling workspace assignments", () => {
	const f = fixture(),
		result = transformCasInvoiceTables(f.tables, f.options)
	const company = records(result.tables, "companies")[0]
	assert.equal(company.id, "client")
	assert.equal(company.legal_name, "Original Seller")
	assert.equal(company.tin, "123-456-789")
	assert.equal(company.managing_firm_company_id, "platform")
	assert.equal(company.workspace_type, "business")
	assert.equal(company.software_name, "Quanby E-Invoicing")
	assert.equal(company.software_version, "1.0.0")
	const users = records(result.tables, "users")
	assert.equal(users[0].branch_id, "1002")
	assert.equal(users[1].company_id, null)
	assert.equal(users[1].branch_id, null)
	assert.ok(users.every(user => user.password === "" && user.is_suspended === "t"))
	assert.equal(result.changes.companyOwnership[0].originalManagerId, "old-firm")
	assert.equal(
		result.changes.archivalUsers.find(row => row.userId === "orphan").clearedBranchId,
		"999"
	)
})

test("attributes only existing null GL branches using exact source links and propagates to invoice evidence", () => {
	const f = fixture(),
		result = transformCasInvoiceTables(f.tables, f.options)
	assert.ok(records(result.tables, "gl_journal_entries").every(row => row.branch_id === "1002"))
	assert.equal(records(result.tables, "journal_batches")[0].branch_id, "1002")
	assert.equal(records(result.tables, "looseleaf_source_documents")[0].branch_id, "1002")
	assert.equal(records(result.tables, "sales_payments")[0].company_id, "client")
	assert.equal(result.changes.journalBranchBackfills.length, 3)
	assert.equal(records(result.tables, "gl_journal_entry_lines")[0].debit_amount, "1120.00")
})

test("leaves unassigned invoice branches, nonnull journal branches and conflicting journal ownership unchanged", () => {
	const f = fixture()
	const entries = f.tables.get("gl_journal_entries")
	entries.rows[0][entries.columns.indexOf("source_document_id")] = "another-invoice"
	entries.rows[1][entries.columns.indexOf("branch_id")] = "3"
	const result = transformCasInvoiceTables(f.tables, f.options)
	assert.equal(records(result.tables, "gl_journal_entries")[0].branch_id, null)
	assert.equal(records(result.tables, "gl_journal_entries")[1].branch_id, "1003")
	assert.ok(result.changes.journalBranchIssues.length >= 2)
	const g = fixture(),
		invoices = g.tables.get("sales_invoice")
	invoices.rows[0][invoices.columns.indexOf("branch_id")] = null
	const unassigned = transformCasInvoiceTables(g.tables, g.options)
	assert.equal(records(unassigned.tables, "sales_invoice")[0].branch_id, null)
	assert.ok(records(unassigned.tables, "gl_journal_entries").every(row => row.branch_id === null))
})

test("rejects authentication tables, unsafe offsets and missing setup references before producing an import", () => {
	const f = fixture()
	f.tables.set("accounts", table([{ id: "credential", password: "never-import" }]))
	assert.throws(() => transformCasInvoiceTables(f.tables, f.options), /FORBIDDEN_IMPORT_TABLE/)
	const g = fixture()
	assert.throws(
		() => transformCasInvoiceTables(g.tables, { ...g.options, serialOffset: 2_147_483_647 }),
		/UNSAFE_MAPPED_ID/
	)
	const chart = g.tables.get("chart_of_accounts")
	chart.rows[1][chart.columns.indexOf("parent_account_id")] = "999"
	assert.throws(() => transformCasInvoiceTables(g.tables, g.options), /UNMAPPED_FOREIGN_KEY/)
})

test("derives only internal document keys using trigger branch/type rules and preserves printed numbers", () => {
	const f = fixture(),
		t = f.tables.get("sales_invoice"),
		index = Object.fromEntries(t.columns.map((name, i) => [name, i]))
	t.rows[0][index.invoice_no] = "  000017  "
	t.rows[0][index.document_number_key] = null
	const branch = [...t.rows[0]]
	branch[index.id] = "18"
	branch[index.document_type] = "invoice"
	branch[index.series_branch_code] = "001"
	branch[index.canonical_journal_entry_id] = null
	t.rows.push(branch)
	const historical = [...branch]
	historical[index.id] = "19"
	historical[index.record_origin] = "historical"
	historical[index.invoice_no] = "   "
	historical[index.document_number_key] = "stale"
	t.rows.push(historical)
	const result = transformCasInvoiceTables(f.tables, f.options),
		invoices = records(result.tables, "sales_invoice")
	assert.equal(invoices[0].document_number_key, "17")
	assert.equal(invoices[1].document_number_key, "001:sales_invoice:17")
	assert.equal(invoices[2].document_number_key, null)
	assert.equal(invoices[0].invoice_no, "  000017  ")
	assert.equal(invoices[0].receipt_no, "SI-17")
	assert.equal(result.changes.documentNumberKeys.length, 3)
})

test("creates a company-owned posting alias for every aliased original GL line so reversal codes remain valid", () => {
	const f = fixture(),
		original = JSON.stringify([...f.tables]),
		targetFinance = JSON.stringify(f.options.financeAccounts)
	const result = transformCasInvoiceTables(f.tables, f.options),
		chart = records(result.tables, "chart_of_accounts")
	const alias = chart.find(row => row.company_id === "client" && row.account_code === "CAS-4020")
	assert.ok(alias, "original aliased GL account must be a company-owned posting code")
	assert.equal(alias.id, "1500000011")
	assert.equal(alias.account_name, "Old Account")
	assert.equal(alias.account_type, "income")
	assert.equal(alias.normal_balance, "credit")
	assert.equal(alias.parent_account_id, null)
	assert.equal(alias.is_posting_account, "t")
	assert.equal(alias.is_active, "t")
	assert.equal(alias.is_system_required, "f")
	assert.equal(alias.status, "active")
	assert.equal(alias.created_at, "2026-01-01 00:00:00")
	assert.match(alias.account_notes, /CAS invoice import/)
	assert.equal(result.changes.financeCompanyAliases.length, 1)
	assert.equal(chart.find(row => row.id === "1005").account_code, "4020")
	assert.equal(chart.find(row => row.id === "1005").normal_balance, "debit")
	assert.equal(JSON.stringify([...f.tables]), original)
	assert.equal(
		JSON.stringify(f.options.financeAccounts),
		targetFinance,
		"existing demo finance configuration remains unchanged"
	)
})

test("company posting alias IDs are stable across source company order and distinct for each affected company", () => {
	const f = fixture()
	const add = (name, object) => {
		const t = f.tables.get(name)
		t.rows.push(t.columns.map(column => object[column] ?? null))
	}
	add("companies", {
		...records(f.tables, "companies")[0],
		id: "alpha",
		legal_name: "Second Original Seller",
	})
	add("branches", { id: "4", company_id: "alpha" })
	add("chart_of_accounts", {
		...records(f.tables, "chart_of_accounts")[1],
		id: "7",
		company_id: "alpha",
		parent_account_id: null,
	})
	add("sales_invoice", {
		...records(f.tables, "sales_invoice")[0],
		id: "18",
		company_id: "alpha",
		branch_id: "4",
		customer_id: null,
		canonical_journal_entry_id: "44",
	})
	add("gl_journal_entries", {
		id: "44",
		company_id: "alpha",
		branch_id: null,
		source_module: "sales-invoice",
		source_document_id: "18",
		status: "Posted",
	})
	add("gl_journal_entry_lines", {
		id: "83",
		entry_id: "44",
		account_id: "11",
		debit_amount: "0.00",
		credit_amount: "1120.00",
	})
	const first = transformCasInvoiceTables(f.tables, f.options)
	f.tables.get("companies").rows.reverse()
	const second = transformCasInvoiceTables(f.tables, f.options)
	const ids = result =>
		result.changes.financeCompanyAliases.map(row => [row.companyId, row.accountId]).sort()
	assert.deepEqual(ids(first), [
		["alpha", "1500000011"],
		["client", "1500001011"],
	])
	assert.deepEqual(ids(first), ids(second))
	assert.equal(new Set(ids(first).map(row => row[1])).size, 2)
	const chart = records(first.tables, "chart_of_accounts")
	const journals = new Map(records(first.tables, "gl_journal_entries").map(row => [row.id, row]))
	const accounts = new Map(
		records(first.tables, "finance_chart_accounts").map(row => [row.id, row])
	)
	for (const line of records(first.tables, "gl_journal_entry_lines")) {
		const account = accounts.get(line.account_id)
		if (!account?.account_code.startsWith("CAS-")) continue
		const owner = journals.get(line.entry_id).company_id
		assert.ok(
			chart.some(
				row =>
					row.company_id === owner &&
					row.account_code === account.account_code &&
					row.is_posting_account === "t" &&
					row.is_active === "t" &&
					row.status === "active"
			)
		)
	}
})

test("fails closed on an incompatible existing owned alias or a generated account ID collision", () => {
	const f = fixture(),
		t = f.tables.get("chart_of_accounts")
	const existing = {
		...records(f.tables, "chart_of_accounts")[1],
		id: "8",
		account_code: "CAS-4020",
		is_active: "f",
		parent_account_id: null,
	}
	t.rows.push(t.columns.map(column => existing[column] ?? null))
	assert.throws(
		() => transformCasInvoiceTables(f.tables, f.options),
		/INCOMPATIBLE_COMPANY_FINANCE_ALIAS/
	)
	const g = fixture(),
		other = g.tables.get("chart_of_accounts")
	const collision = {
		...records(g.tables, "chart_of_accounts")[1],
		id: "1499999011",
		account_code: "6000",
		parent_account_id: null,
	}
	other.rows.push(other.columns.map(column => collision[column] ?? null))
	assert.throws(() => transformCasInvoiceTables(g.tables, g.options), /ALIAS_COA_ID_COLLISION/)
})
