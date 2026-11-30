import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import test from "node:test"
import { pathToFileURL } from "node:url"

const types = readFileSync(
	new URL("../src/migrations/20261130180000_adjustment_series_types.sql", import.meta.url),
	"utf8"
)
const series = readFileSync(
	new URL("../src/migrations/20261130181000_adjustment_serial_series.sql", import.meta.url),
	"utf8"
)

test("adjustment serial migration does not rewrite issued document numbers", () => {
	assert.match(types, /ADD VALUE IF NOT EXISTS 'credit_memo'/)
	assert.match(types, /ADD VALUE IF NOT EXISTS 'debit_memo'/)
	assert.match(types, /ADD VALUE IF NOT EXISTS 'offline_sync'/)
	assert.doesNotMatch(series, /UPDATE\s+adjustment_documents\s+SET\s+document_no\b/i)
	assert.doesNotMatch(series, /\bSET\s+document_no\s*=/i)
	assert.match(series, /ADD COLUMN IF NOT EXISTS series_code/)
	assert.match(series, /adjustment_documents_series_uidx/)
	assert.match(series, /Existing adjustment document numbers were not renumbered/)
})

test(
	"existing adjustment numbers stay in place and the new series continues after them",
	{ skip: !process.env.WORKSPACE_TEST_PGLITE_MODULE },
	async t => {
		const { PGlite } = await import(pathToFileURL(process.env.WORKSPACE_TEST_PGLITE_MODULE).href)
		const db = new PGlite()
		t.after(() => db.close())
		await db.exec(`
			CREATE TYPE series_doc_type AS ENUM ('invoice', 'sales_invoice', 'service_invoice', 'billing_invoice', 'payment_receipt', 'commercial_invoice');
			CREATE TYPE document_series_status AS ENUM ('active', 'inactive', 'archived', 'exhausted');
			CREATE TYPE adjustment_document_type AS ENUM ('cancelled_sale', 'void', 'sales_return', 'refund', 'correction');
			CREATE TYPE audit_action AS ENUM ('create', 'read', 'update', 'delete', 'post', 'void', 'refund', 'return', 'login', 'logout', 'backup', 'restore_test', 'export');
			CREATE TABLE companies (id text PRIMARY KEY, legal_name text NOT NULL);
			CREATE TABLE document_series (
				id serial PRIMARY KEY,
				company_id text NOT NULL,
				document_type series_doc_type NOT NULL,
				document_title text,
				prefix text NOT NULL,
				start_no bigint NOT NULL,
				next_no bigint NOT NULL,
				end_no bigint NOT NULL,
				is_vat boolean NOT NULL DEFAULT true,
				is_primary boolean NOT NULL DEFAULT true,
				status document_series_status NOT NULL DEFAULT 'active',
				is_active boolean NOT NULL DEFAULT true,
				notes text
			);
			CREATE TABLE adjustment_documents (
				id serial PRIMARY KEY,
				company_id text NOT NULL,
				document_no text NOT NULL UNIQUE,
				document_type adjustment_document_type NOT NULL,
				issued_at timestamp NOT NULL DEFAULT now()
			);
			CREATE TABLE audit_logs (
				id serial PRIMARY KEY,
				company_id text,
				action audit_action NOT NULL,
				module text NOT NULL,
				entity_name text NOT NULL,
				entity_id text,
				activity text NOT NULL,
				new_values jsonb
			);
			CREATE TABLE sales_invoice (
				id serial PRIMARY KEY,
				company_id text NOT NULL,
				invoice_no text,
				receipt_no text NOT NULL
			);
			INSERT INTO companies VALUES ('co', 'Existing Co');
			INSERT INTO adjustment_documents (company_id, document_no, document_type, issued_at)
			VALUES
				('co', 'ADJ-2026-000023', 'void', '2026-11-01'),
				('co', 'ADJ-2026-000003', 'sales_return', '2026-11-02');
			INSERT INTO sales_invoice (company_id, invoice_no, receipt_no) VALUES ('co', '000023', '000023');
		`)
		const before = (await db.query("SELECT id, document_no FROM adjustment_documents ORDER BY id")).rows
		await db.exec(types)
		await db.exec(series)
		await db.exec(series)
		const after = (await db.query("SELECT id, document_no, series_code, series_no FROM adjustment_documents ORDER BY id")).rows
		assert.deepEqual(
			after.map(row => ({ id: row.id, document_no: row.document_no })),
			before
		)
		assert.equal(after[0].series_code, "VD")
		assert.equal(Number(after[0].series_no), 23)
		assert.equal(after[1].series_code, "CM")
		assert.equal(Number(after[1].series_no), 3)
		const cursors = (
			await db.query(
				"SELECT document_type, next_no FROM document_series WHERE company_id = 'co' ORDER BY document_type"
			)
		).rows
		const credit = cursors.find(row => row.document_type === "credit_memo")
		const voidSeries = cursors.find(row => row.document_type === "void_adjustment")
		assert.equal(Number(credit.next_no), 4)
		assert.equal(Number(voidSeries.next_no), 24)
		const audit = (await db.query("SELECT count(*)::int AS n FROM audit_logs")).rows[0]
		assert.ok(Number(audit.n) >= 2)
		await assert.rejects(
			() =>
				db.exec(
					"INSERT INTO adjustment_documents (company_id, document_no, document_type, series_code, series_no, series_scope, issued_at) VALUES ('co', 'VD-000001', 'void', 'VD', 1, '', '2026-12-01')"
				),
			/chronological|lower number/i
		)
		await assert.rejects(
			() =>
				db.exec(
					"INSERT INTO adjustment_documents (company_id, document_no, document_type, series_code, series_no, series_scope, issued_at) VALUES ('co', '000023', 'debit_memo', 'DM', 23, '', '2026-12-02')"
				),
			/invoice serial/i
		)
		await db.exec(
			"INSERT INTO adjustment_documents (company_id, document_no, document_type, series_code, series_no, series_scope, issued_at) VALUES ('co', 'CM-000004', 'sales_return', 'CM', 4, '', '2026-12-03')"
		)
		await assert.rejects(
			() =>
				db.exec(
					"INSERT INTO adjustment_documents (company_id, document_no, document_type, series_code, series_no, series_scope, issued_at) VALUES ('co', 'CM-000004', 'sales_return', 'CM', 4, '', '2026-12-03')"
				),
			/duplicate|unique/i
		)
	}
)
