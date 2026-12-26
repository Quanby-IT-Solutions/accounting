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

async function createReportFixture(t) {
	const policy = await loadReportSource("invoice-report-policy")
	const { invoiceReportQuery } = await loadReportSource("invoice-report-query", {
		"./invoice-report-policy": policy,
	})
	const db = new PGlite()
	t.after(() => db.close())
	await db.exec(`
		CREATE TABLE branches (id int, company_id text, name text);
		CREATE TABLE customers (id int, company_id text, name text);
		CREATE TABLE sales_invoice (
			id int, company_id text, branch_id int, customer_id int,
			net_amount numeric, amount_paid numeric, canonical_journal_entry_id int,
			invoice_no text, receipt_no text, status text, transaction_date timestamp,
			record_origin text, buyer_delivery_status text
		);
		CREATE TABLE transaction_documents (
			id int, company_id text, invoice_id int, kind text, event text,
			snapshot jsonb, created_at timestamptz
		);
		CREATE TABLE gl_journal_entries (
			id int, company_id text, branch_id int, status text, source_module text, source_document_id text
		);
		CREATE TABLE sales_returns (
			id int, sales_invoice_id int, return_amount numeric,
			reversal_journal_entry_id int, returned_at timestamp, reason text, linked_refund_id int
		);
		CREATE TABLE refund_transactions (
			id int, sales_invoice_id int, refund_amount numeric,
			reversal_journal_entry_id int, refunded_at timestamp, reason text, refund_method text
		);
		CREATE TABLE audit_logs (
			id int GENERATED ALWAYS AS IDENTITY, company_id text, entity_id text, module text,
			entity_name text, action text, new_values jsonb
		);
		CREATE TABLE invoice_delivery_events (
			id int PRIMARY KEY, company_id text, sales_invoice_id int, status text
		);
		INSERT INTO sales_invoice
		SELECT id, 'company-a', CASE WHEN id=6 THEN 2 ELSE 1 END, 1, 10.25, 0,
			id, id::text, id::text, 'posted', '2026-12-02', 'system_issued',
			CASE WHEN id<=2 THEN 'sent' WHEN id=3 THEN 'failed' END
		FROM generate_series(1, 6) id;
		INSERT INTO gl_journal_entries
		SELECT id, company_id, branch_id, 'Posted', 'sales-invoice', id::text FROM sales_invoice;
		INSERT INTO audit_logs(company_id, entity_id, module, entity_name, action, new_values)
		VALUES
			('company-a','1','sales-invoice','sales_invoice','read','{"accessMethod":"buyer-email-link-click","deliveryMode":"email"}'),
			('company-a','2','sales-invoice','sales_invoice','read','{"accessMethod":"buyer-link","deliveryMode":"email"}'),
			('company-a','3','sales-invoice','sales_invoice','read','{"accessMethod":"buyer-email-link-click","deliveryMode":"email"}'),
			('company-a','3','sales-invoice','sales_invoice','read','{"accessMethod":"buyer-link","deliveryMode":"email"}'),
			('company-a','3','sales-invoice','sales_invoice','read','{"accessMethod":"buyer-link","deliveryMode":"qr"}'),
			('company-a','4','sales-invoice','sales_invoice','read','{"accessMethod":"buyer-link","deliveryMode":"link"}'),
			('company-a','5','sales-invoice','sales_invoice','create','{"accessMethod":"buyer-link","deliveryMode":"email"}'),
			('company-b','5','sales-invoice','sales_invoice','read','{"accessMethod":"buyer-link","deliveryMode":"email"}'),
			('company-a','6','sales-invoice','sales_invoice','read','{"accessMethod":"buyer-link","deliveryMode":"qr"}');
	`)

	const dialect = new PgDialect()
	async function reportWith(storage, deliveryStatus) {
		const { sql, params } = dialect.sqlToQuery(
			invoiceReportQuery(
				"company-a",
				1,
				{ from: "2026-12-01", to: "2026-12-03", deliveryStatus },
				100,
				storage
			)
		)
		const {
			rows: [report],
		} = await db.query(sql, params)
		assert.equal(report.invalid, false)
		return report
	}
	return { db, reportWith }
}

test("counts email clicks and distinct invoice views separately across delivery modes", async t => {
	const { reportWith } = await createReportFixture(t)
	const report = await reportWith({ auditHistory: true })
	assert.deepEqual(report.analytics.delivery, {
		emailSent: 2,
		emailPending: 0,
		emailFailed: 1,
		received: 3,
		qrViewed: 1,
		invoiceViewed: 3,
	})
})

test("counts only provider failures of the latest accepted send in the email status and analytics", async t => {
	const { db, reportWith } = await createReportFixture(t)
	await db.exec(`
		UPDATE sales_invoice SET buyer_delivery_status='sent' WHERE id IN (4,5,6);
		INSERT INTO invoice_delivery_events VALUES
			(100,'company-a',1,'sent'), (200,'company-a',2,'sent'),
			(300,'company-a',3,'sent'), (301,'company-a',3,'failed'),
			(400,'company-a',4,'sent'), (401,'company-a',4,'sent'),
			(500,'company-a',5,'sent'), (600,'company-a',6,'sent');
		INSERT INTO audit_logs(company_id,entity_id,module,entity_name,action,new_values)
		SELECT company_id,attempt_id,'sales-invoice','invoice_delivery_events','update',jsonb_build_object(
			'protocol','buyer-invoice-provider-event-v1',
			'salesInvoiceId',invoice_id,'providerEvent',provider_event)
		FROM (VALUES
			('company-a','100','1','email.bounced'),
			('company-a','100','1','email.opened'),
			('company-a','100','1','email.complained'),
			('company-a','200','2','email.failed'),
			('company-a','400','4','email.bounced'),
			('company-a','401','4','email.delivered'),
			('company-a','500','5','email.complained'),
			('company-b','500','5','email.failed'),
			('company-a','600','6','email.failed')
		) events(company_id,attempt_id,invoice_id,provider_event);
	`)

	const history = { auditHistory: true, emailHistory: true }
	const report = await reportWith(history)
	assert.equal(report.analytics.delivery.emailSent, 5)
	assert.equal(report.analytics.delivery.emailFailed, 3)
	const failed = await reportWith(history, "failed")
	assert.deepEqual(
		failed.rows.map(row => [row.id, row.deliveryStatus]),
		[
			[3, "failed"],
			[2, "failed"],
			[1, "failed"],
		]
	)
	assert.equal(failed.analytics.delivery.emailSent, 3)
	assert.equal(failed.analytics.delivery.emailFailed, 3)

	const withoutProviderHistory = await reportWith({ emailHistory: true }, "failed")
	assert.deepEqual(
		withoutProviderHistory.rows.map(row => row.id),
		[3]
	)
	assert.equal(withoutProviderHistory.analytics.delivery.emailFailed, 1)
})
