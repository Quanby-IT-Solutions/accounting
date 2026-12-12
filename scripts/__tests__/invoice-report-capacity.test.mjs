import assert from "node:assert/strict"
import { readFile } from "node:fs/promises"
import { createRequire } from "node:module"
import { performance } from "node:perf_hooks"
import test from "node:test"
import { PGlite } from "@electric-sql/pglite"
import ts from "typescript"

const backendUrl = new URL("../../apps/backend/", import.meta.url)
const require = createRequire(new URL("package.json", backendUrl))
const { PgDialect } = require("drizzle-orm/pg-core")

async function loadReportSource(filename, dependencies = {}) {
	const url = new URL(`src/modules/v1/invoice-reports/${filename}.ts`, backendUrl)
	const source = await readFile(url, "utf8")
	const compiled = ts.transpileModule(source, {
		compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
	}).outputText
	const exports = {}
	new Function("require", "exports", compiled)(name => dependencies[name] ?? require(name), exports)
	return exports
}

const schema = `
	CREATE TABLE branches(id int PRIMARY KEY, company_id text NOT NULL, name text NOT NULL);
	CREATE TABLE customers(id int PRIMARY KEY, company_id text NOT NULL, name text NOT NULL);
	CREATE TABLE sales_invoice(
		id int PRIMARY KEY, company_id text NOT NULL, branch_id int NOT NULL,
		customer_id int NOT NULL, net_amount numeric NOT NULL, amount_paid numeric NOT NULL,
		canonical_journal_entry_id int, invoice_no text, receipt_no text,
		status text NOT NULL, transaction_date timestamp NOT NULL, record_origin text NOT NULL,
		buyer_delivery_status text, manual_serial text
	);
	CREATE INDEX sales_branch_date_idx ON sales_invoice (branch_id, transaction_date);
	CREATE UNIQUE INDEX sales_receipt_company_idx ON sales_invoice (company_id, receipt_no);
	CREATE TABLE transaction_documents(
		id int PRIMARY KEY, company_id text NOT NULL, invoice_id int NOT NULL,
		kind text NOT NULL, event text NOT NULL, snapshot jsonb NOT NULL, created_at timestamptz NOT NULL
	);
	CREATE INDEX transaction_documents_invoice_idx
		ON transaction_documents (company_id, invoice_id, created_at);
	CREATE TABLE gl_journal_entries(
		id int PRIMARY KEY, company_id text, branch_id int, status text, source_module text,
		source_document_id text
	);
	CREATE TABLE sales_returns(
		id int PRIMARY KEY, sales_invoice_id int, return_amount numeric, reversal_journal_entry_id int,
		returned_at timestamp, reason text, linked_refund_id int
	);
	CREATE TABLE refund_transactions(
		id int PRIMARY KEY, sales_invoice_id int, refund_amount numeric, reversal_journal_entry_id int,
		refunded_at timestamp, reason text, refund_method text
	);
	INSERT INTO branches SELECT n, 'fixture-' || ((n + 1) / 2), 'Branch ' || n
		FROM generate_series(1, 12) n;
	INSERT INTO customers SELECT n, 'fixture-' || n, 'Synthetic customer ' || n
		FROM generate_series(1, 6) n;
`

async function extendFixture(db, first, last) {
	await db.query(
		`INSERT INTO sales_invoice
		SELECT n, 'fixture-' || ((n - 1) % 6 + 1), ((n - 1) % 6) * 2 + ((n - 1) / 6) % 2 + 1,
			(n - 1) % 6 + 1, 1120, 0, n, 'FIX-' || n, 'FIX-' || n, 'posted',
			timestamp '2026-01-01' + (n % 330) * interval '1 day',
			'system_issued', 'sent', NULL
		FROM generate_series($1::int, $2::int) n`,
		[first, last]
	)
	await db.query(
		`INSERT INTO gl_journal_entries
		SELECT id, company_id, branch_id, 'Posted', 'sales-invoice', id::text
		FROM sales_invoice WHERE id BETWEEN $1 AND $2`,
		[first, last]
	)
	await db.query(
		`INSERT INTO transaction_documents
		SELECT i.id, i.company_id, i.id, 'invoice', 'invoice_posted',
			jsonb_build_object('receipt', jsonb_build_object(
				'companyId', i.company_id, 'branchName', 'Branch ' || i.branch_id,
				'customerName', 'Synthetic customer ' || i.customer_id
			)), i.transaction_date AT TIME ZONE 'UTC'
		FROM sales_invoice i WHERE id BETWEEN $1 AND $2`,
		[first, last]
	)
	await db.exec("ANALYZE")
}

function percentile(values, quantile) {
	const sorted = values.toSorted((a, b) => a - b)
	return Number(sorted[Math.ceil(sorted.length * quantile) - 1].toFixed(2))
}

test(
	"measures the Dashboard report on growing, isolated synthetic invoice data",
	{ skip: process.env.EINVOICE_LOCAL_CAPACITY !== "1" },
	async t => {
		const policy = await loadReportSource("invoice-report-policy")
		const { invoiceReportQuery } = await loadReportSource("invoice-report-query", {
			"./invoice-report-policy": policy,
		})
		const db = new PGlite()
		t.after(() => db.close())
		await db.exec(schema)
		const dialect = new PgDialect()
		const statements = Array.from({ length: 6 }, (_, i) =>
			dialect.sqlToQuery(
				invoiceReportQuery(
					`fixture-${i + 1}`,
					null,
					{ from: "2026-01-01", to: "2026-12-31" },
					policy.INVOICE_REPORT_PREVIEW_LIMIT
				)
			)
		)
		const readReport = async (tenant, expectedCount) => {
			const { sql, params } = statements[tenant]
			const started = performance.now()
			const {
				rows: [row],
			} = await db.query(sql, params)
			const elapsed = performance.now() - started
			assert.equal(row.invalid, false)
			assert.equal(row.totals.recordCount, String(expectedCount))
			assert.equal(row.totals.issuedCount, String(expectedCount))
			assert.equal(Number(row.totals.netInvoiced), expectedCount * 1120)
			assert.equal(row.rows.length, policy.INVOICE_REPORT_PREVIEW_LIMIT)
			assert.ok(
				row.rows.every(item => (item.id - 1) % 6 === tenant && item.includedInFinancials === true)
			)
			return elapsed
		}
		let previousSize = 0
		for (const invoiceCount of [6_000, 30_000, 60_000]) {
			await extendFixture(db, previousSize + 1, invoiceCount)
			previousSize = invoiceCount
			const invoicesPerCompany = invoiceCount / statements.length
			await readReport(0, invoicesPerCompany)
			const samples = []
			const clients = 4
			const runStart = performance.now()
			for (let batch = 0; batch < 6; batch += 1) {
				const group = await Promise.all(
					Array.from({ length: clients }, (_, offset) =>
						readReport((batch * clients + offset) % statements.length, invoicesPerCompany)
					)
				)
				samples.push(...group)
			}
			const elapsed = performance.now() - runStart
			const {
				rows: [footprint],
			} = await db.query(`
				SELECT (pg_total_relation_size('sales_invoice') +
					pg_total_relation_size('transaction_documents') +
					pg_total_relation_size('gl_journal_entries'))::text AS bytes
			`)
			t.diagnostic(
				JSON.stringify({
					scope: "isolated embedded PostgreSQL Dashboard query",
					companies: statements.length,
					invoiceCount,
					invoicesPerCompany,
					parallelRequestsSubmitted: clients,
					measuredReads: samples.length,
					p50ElapsedMs: percentile(samples, 0.5),
					p95ElapsedMs: percentile(samples, 0.95),
					readsPerSecond: Number(((samples.length * 1000) / elapsed).toFixed(2)),
					invoiceArchiveAndJournalDatabaseBytes: Number(footprint.bytes),
					correctTotalsAndTenantIsolation: true,
				})
			)
		}
	}
)
