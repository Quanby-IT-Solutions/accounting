import assert from "node:assert/strict"
import { readFile } from "node:fs/promises"
import { createRequire } from "node:module"
import test from "node:test"
import { PGlite } from "@electric-sql/pglite"
import ts from "typescript"

const backend = new URL("../../apps/backend/", import.meta.url)
const require = createRequire(new URL("package.json", backend))
const { PgDialect } = require("drizzle-orm/pg-core")

async function loadReportSource(filename, dependencies = {}) {
	const url = new URL(`src/modules/v1/invoice-reports/${filename}.ts`, backend)
	const source = await readFile(url, "utf8")
	const compiled = ts.transpileModule(source, {
		compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
	}).outputText
	const exports = {}
	new Function("require", "exports", compiled)(name => dependencies[name] ?? require(name), exports)
	return exports
}

test("dashboard analytics use every admitted invoice and retain exact cents", async t => {
	const policy = await loadReportSource("invoice-report-policy")
	const { invoiceReportQuery } = await loadReportSource("invoice-report-query", {
		"./invoice-report-policy": policy,
	})
	const db = new PGlite()
	t.after(() => db.close())
	await db.exec(`
		CREATE TABLE branches (id int PRIMARY KEY, company_id text, name text);
		CREATE TABLE customers (id int PRIMARY KEY, company_id text, name text);
		CREATE TABLE sales_invoice (
			id int PRIMARY KEY, company_id text, branch_id int, customer_id int,
			net_amount numeric(16,2), amount_paid numeric(16,2), canonical_journal_entry_id int,
			invoice_no text, receipt_no text, status text, transaction_date timestamp,
			record_origin text, buyer_delivery_status text, manual_serial text
		);
		CREATE TABLE transaction_documents (
			id int PRIMARY KEY, company_id text, invoice_id int, kind text, event text,
			snapshot jsonb, created_at timestamptz
		);
		CREATE TABLE gl_journal_entries (
			id int PRIMARY KEY, company_id text, branch_id int, status text,
			source_module text, source_document_id text
		);
		CREATE TABLE sales_returns (
			id int PRIMARY KEY, sales_invoice_id int, return_amount numeric(16,2),
			reversal_journal_entry_id int, returned_at timestamp, reason text, linked_refund_id int
		);
		CREATE TABLE refund_transactions (
			id int PRIMARY KEY, sales_invoice_id int, refund_amount numeric(16,2),
			reversal_journal_entry_id int, refunded_at timestamp, reason text, refund_method text
		);
		INSERT INTO sales_invoice
		SELECT id, 'company-a', 1, 1, 10.25, 4.50, id, id::text, id::text,
			'partially_paid', '2026-12-02', 'system_issued', 'sent', NULL
		FROM generate_series(10, 110) id;
		INSERT INTO sales_invoice VALUES
			(1,'company-a',1,1,90071992547409.91,90071992547409.91,1,'1','1',
				'paid','2026-12-01','system_issued','sent',NULL),
			(2,'company-a',1,1,100.00,0,2,'2','2','draft','2026-12-03','system_issued','sent',NULL),
			(3,'company-a',1,1,100.00,0,NULL,'3','3','posted','2026-12-03','system_issued','sent',NULL),
			(4,'company-b',1,1,100.00,0,4,'4','4','posted','2026-12-03','system_issued','sent',NULL),
			(5,'company-a',2,1,100.00,0,5,'5','5','posted','2026-12-03','system_issued','sent',NULL),
			(6,'company-a',1,1,100.00,0,6,'6','6','posted','2026-11-30','system_issued','sent',NULL);
		INSERT INTO gl_journal_entries
		SELECT id, company_id, branch_id, 'Posted', 'sales-invoice', id::text
		FROM sales_invoice WHERE canonical_journal_entry_id IS NOT NULL;
		INSERT INTO gl_journal_entries VALUES (999,'company-a',1,'Posted','sales-returns','1');
		INSERT INTO sales_returns VALUES (1,1,0.01,999,'2026-12-03','Synthetic credit',NULL);
	`)
	const dialect = new PgDialect()
	async function reportForRange(from, to) {
		const { sql, params } = dialect.sqlToQuery(
			invoiceReportQuery("company-a", 1, { from, to }, 100)
		)
		const {
			rows: [report],
		} = await db.query(sql, params)
		return report
	}
	const report = await reportForRange("2026-12-01", "2026-12-03")
	assert.equal(report.invalid, false)
	assert.equal(report.rows.length, 100)
	assert.equal(
		report.rows.some(row => row.id === 1),
		false
	)
	assert.deepEqual(report.analytics, {
		appliedPayments: "90071992547864.40",
		fullySettledCount: 1,
		openBalanceCount: 101,
		daily: [
			{
				issueDate: "2026-12-01",
				netInvoiced: "90071992547409.90",
				appliedPayments: "90071992547409.90",
				issuedCount: 1,
			},
			{
				issueDate: "2026-12-02",
				netInvoiced: "1035.25",
				appliedPayments: "454.50",
				issuedCount: 101,
			},
		],
		topCustomers: [{ customerName: null, netInvoiced: "90071992548445.15", issuedCount: 102 }],
	})
	const noAdmittedInvoices = await reportForRange("2026-12-03", "2026-12-03")
	assert.equal(noAdmittedInvoices.rows.length, 2)
	assert.deepEqual(noAdmittedInvoices.analytics, {
		appliedPayments: "0.00",
		fullySettledCount: 0,
		openBalanceCount: 0,
		daily: [],
		topCustomers: [],
	})
})
