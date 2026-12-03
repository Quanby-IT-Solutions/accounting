import assert from "node:assert/strict"
import { createHash } from "node:crypto"
import { test } from "node:test"

import {
	assertArchiveBranchCompatibility,
	assertCasSeedTarget,
	insertBatches,
	orderImportTables,
	parseCasSeedArguments,
	seedCasInvoices,
	verifyEmbeddedPdfs,
} from "../dist/cas-invoice-seed.js"

test("CAS seed defaults to read-only and requires an explicit exact database for apply", () => {
	const args = ["--cas-backup", "/backup.sql", "--report-file", "/report.json"]
	assert.equal(parseCasSeedArguments(args).apply, false)
	assert.throws(() => parseCasSeedArguments([...args, "--apply"]))
	assert.equal(
		parseCasSeedArguments([...args, "--apply", "--expected-database", "invoicing"]).apply,
		true
	)
	for (const name of ["accounting_pos", "postgres", "invoicing_copy"])
		assert.throws(() => assertCasSeedTarget(name))
	assert.doesNotThrow(() => assertCasSeedTarget("invoicing"))
})

test("the actual seed rejects a wrong connected database before reading files or mutating state", async () => {
	const queries = []
	const client = {
		query: async statement => {
			queries.push(statement)
			return { rows: [{ name: "accounting_pos" }] }
		},
	}
	await assert.rejects(
		() =>
			seedCasInvoices(client, {
				backupPath: "/not-read.sql",
				reportPath: "/not-written.json",
				apply: true,
				expectedDatabase: "invoicing",
			}),
		/no changes made/
	)
	assert.equal(queries.length, 1)
	assert.match(queries[0], /^SELECT current_database/)
})

test("insert batches bind COPY text as data without interpreting SQL or money", () => {
	const rows = [
		["1", "100000000000.01", "'); DROP TABLE users; --"],
		["2", "0.00", null],
	]
	const batches = insertBatches("sales_invoice", ["id", "net_amount", "notes"], rows, 1)
	assert.equal(batches.length, 2)
	assert.ok(!batches[0].text.includes("DROP TABLE"))
	assert.deepEqual(batches[0].values, rows[0])
	assert.match(batches[0].text, /INSERT INTO "public"\."sales_invoice"/)
})

test("dependency order honors real foreign keys and refuses unsupported cycles", () => {
	const tables = new Map([
		["sales_invoice", { columns: ["id", "company_id"], rows: [["1", "client-a"]] }],
		["companies", { columns: ["id"], rows: [["client-a"]] }],
	])
	const fks = [
		{
			table: "sales_invoice",
			columns: ["company_id"],
			referencedTable: "companies",
			referencedColumns: ["id"],
		},
	]
	assert.deepEqual(orderImportTables(tables, fks), ["companies", "sales_invoice"])
	assert.throws(() =>
		orderImportTables(tables, [
			...fks,
			{
				table: "companies",
				columns: ["id"],
				referencedTable: "sales_invoice",
				referencedColumns: ["company_id"],
			},
		])
	)
})

test("embedded PDF payloads must match both recorded size and SHA256", () => {
	const pdf = Buffer.from("%PDF-1.7\nfixture")
	const row = [
		"\\x" + pdf.toString("hex"),
		createHash("sha256").update(pdf).digest("hex"),
		String(pdf.length),
	]
	const tables = new Map([
		["transaction_documents", { columns: ["pdf_bytes", "pdf_sha256", "byte_size"], rows: [row] }],
	])
	assert.equal(verifyEmbeddedPdfs(tables), 1)
	row[2] = "1"
	assert.throws(() => verifyEmbeddedPdfs(tables), /PDF/)
})

test("captured numeric branches cannot silently point to old IDs after remapping", () => {
	const snapshot = { receipt: { branchId: "00000" } }
	const documents = { columns: ["invoice_id", "snapshot"], rows: [["1", JSON.stringify(snapshot)]] }
	const tables = new Map([
		["transaction_documents", documents],
		["sales_invoice", { columns: ["id", "branch_id"], rows: [["1", "1000000002"]] }],
	])
	assert.doesNotThrow(() => assertArchiveBranchCompatibility(tables))
	snapshot.receipt.branchId = 2
	documents.rows[0][1] = JSON.stringify(snapshot)
	assert.throws(() => assertArchiveBranchCompatibility(tables), /ID translation/)
})
