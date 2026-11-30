import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import test from "node:test"
import { pathToFileURL } from "node:url"

const migration = readFileSync(
	new URL("../src/migrations/20261130223000_per_branch_sales_invoice_series.sql", import.meta.url),
	"utf8"
)

test("per-branch series migration does not rewrite invoice numbers", () => {
	assert.match(migration, /ADD COLUMN IF NOT EXISTS series_code text/)
	assert.match(migration, /ADD COLUMN IF NOT EXISTS series_branch_code text/)
	assert.match(migration, /ADD COLUMN IF NOT EXISTS series_number bigint/)
	assert.match(migration, /sales_invoice_workspace_branch_series_number_uidx/)
	assert.match(migration, /FOR UPDATE|pg_advisory_xact_lock/)
	assert.doesNotMatch(migration, /SET\s+invoice_no\b/i)
	assert.doesNotMatch(migration, /SET\s+receipt_no\b/i)
	assert.doesNotMatch(migration, /\bDROP COLUMN\b/i)
	assert.doesNotMatch(migration, /\bDELETE FROM\b/i)
})

test(
	"existing invoices stay on head office 000 and branch numbers cannot collide",
	async t => {
		const modulePath = process.env.WORKSPACE_TEST_PGLITE_MODULE
		const { PGlite } = modulePath
			? await import(pathToFileURL(modulePath).href)
			: await import("@electric-sql/pglite")
		const db = new PGlite()
		t.after(() => db.close())
		await db.exec(`
			CREATE TYPE branch_status AS ENUM ('draft', 'active', 'for_review', 'archived');
			CREATE TYPE series_doc_type AS ENUM ('invoice', 'sales_invoice', 'service_invoice', 'commercial_invoice');
			CREATE TABLE companies (
				id text PRIMARY KEY,
				legal_name text NOT NULL,
				trade_name text NOT NULL DEFAULT '',
				business_address text NOT NULL DEFAULT '',
				rdo_code text NOT NULL DEFAULT '',
				ptu_accreditation_no text NOT NULL DEFAULT ''
			);
			CREATE TABLE branches (
				id serial PRIMARY KEY,
				company_id text NOT NULL,
				code text NOT NULL,
				name text NOT NULL,
				address text NOT NULL,
				rdo_code text NOT NULL DEFAULT '',
				permit_to_use_no text NOT NULL DEFAULT '',
				is_head_office boolean NOT NULL DEFAULT false,
				is_active boolean NOT NULL DEFAULT true,
				status branch_status NOT NULL DEFAULT 'active',
				created_at timestamp NOT NULL DEFAULT now(),
				updated_at timestamp NOT NULL DEFAULT now()
			);
			CREATE TABLE document_series (
				id serial PRIMARY KEY,
				company_id text NOT NULL,
				document_type series_doc_type NOT NULL,
				prefix text NOT NULL DEFAULT '',
				start_no bigint NOT NULL DEFAULT 1,
				next_no bigint NOT NULL DEFAULT 1,
				end_no bigint NOT NULL,
				is_primary boolean NOT NULL DEFAULT true,
				is_active boolean NOT NULL DEFAULT true,
				updated_at timestamp NOT NULL DEFAULT now()
			);
			CREATE TABLE sales_invoice (
				id serial PRIMARY KEY,
				company_id text NOT NULL,
				branch_id integer,
				document_type series_doc_type NOT NULL DEFAULT 'sales_invoice',
				invoice_no text,
				receipt_no text NOT NULL,
				record_origin text NOT NULL DEFAULT 'system_issued',
				document_number_key text
			);
			CREATE TABLE branch_document_series (
				id serial PRIMARY KEY,
				company_id text NOT NULL,
				branch_code text NOT NULL,
				document_type text NOT NULL,
				prefix text NOT NULL DEFAULT '',
				start_no bigint NOT NULL,
				next_no bigint NOT NULL,
				end_no bigint NOT NULL,
				is_active boolean NOT NULL DEFAULT true
			);
			CREATE TABLE offline_number_blocks (
				id serial PRIMARY KEY,
				company_id text NOT NULL,
				branch_code text NOT NULL DEFAULT '00000'
			);
			INSERT INTO companies VALUES ('company-a', 'Quanby Solutions Inc.', 'Quanby', 'Pasig', '043', 'PTU-1');
			INSERT INTO document_series (company_id, document_type, start_no, next_no, end_no)
				VALUES ('company-a', 'sales_invoice', 1, 5, 1000);
			INSERT INTO sales_invoice (company_id, invoice_no, receipt_no)
				VALUES ('company-a', '000004', '000004'), ('company-a', '000002', '000002');
		`)
		const before = (
			await db.query("SELECT id, invoice_no, receipt_no FROM sales_invoice ORDER BY id")
		).rows
		await db.exec(migration)
		await db.exec(migration)
		const after = (
			await db.query(
				`SELECT id, invoice_no, receipt_no, series_branch_code, series_number, branch_id
				 FROM sales_invoice ORDER BY id`
			)
		).rows
		assert.deepEqual(
			after.map(row => ({ id: row.id, invoice_no: row.invoice_no, receipt_no: row.receipt_no })),
			before
		)
		assert.deepEqual(
			after.map(row => row.series_branch_code),
			["000", "000"]
		)
		assert.deepEqual(
			after.map(row => Number(row.series_number)),
			[4, 2]
		)
		assert.ok(after.every(row => row.branch_id))
		const head = (
			await db.query(
				"SELECT series_code, tin_branch_suffix FROM branches WHERE company_id = 'company-a' AND series_code = '000'"
			)
		).rows[0]
		assert.equal(head.series_code, "000")
		assert.equal(head.tin_branch_suffix, "00000")
		const cursor = (
			await db.query("SELECT next_no FROM document_series WHERE company_id = 'company-a'")
		).rows[0]
		assert.equal(Number(cursor.next_no), 5)

		await db.exec(`
			INSERT INTO branches (company_id, code, name, address, series_code, tin_branch_suffix, is_head_office)
			VALUES ('company-a', '00001', 'Cebu', 'Cebu City', '001', '00001', false);
			INSERT INTO branch_document_series (company_id, branch_code, document_type, prefix, start_no, next_no, end_no)
			VALUES ('company-a', '00001', 'sales_invoice', '', 1, 1, 10);
		`)
		await db.query(
			`INSERT INTO sales_invoice (company_id, branch_id, invoice_no, receipt_no, series_branch_code, series_number)
			 VALUES ('company-a', (SELECT id FROM branches WHERE series_code = '001'), '000001', 'B-000001', '001', 1)`
		)
		await assert.rejects(
			db.query(
				`INSERT INTO sales_invoice (company_id, invoice_no, receipt_no, series_branch_code, series_number)
				 VALUES ('company-a', '000009', 'B-000009', '001', 1)`
			),
			/duplicate key|unique/i
		)
		const headOfficeDuplicate = await db.query(
			`INSERT INTO sales_invoice (company_id, invoice_no, receipt_no, series_branch_code, series_number)
			 VALUES ('company-a', '000001', 'HO-000001', '000', 1) RETURNING series_number`
		)
		assert.equal(Number(headOfficeDuplicate.rows[0].series_number), 1)

		await db.exec("BEGIN")
		const locked = await db.query(
			`SELECT id, next_no FROM branch_document_series
			 WHERE company_id = 'company-a' AND branch_code = '00001'
			 FOR UPDATE`
		)
		const first = Number(locked.rows[0].next_no)
		await db.query(
			"UPDATE branch_document_series SET next_no = next_no + 1 WHERE id = $1",
			[locked.rows[0].id]
		)
		const second = await db.query(
			"SELECT next_no FROM branch_document_series WHERE id = $1",
			[locked.rows[0].id]
		)
		await db.exec("COMMIT")
		assert.equal(Number(second.rows[0].next_no), first + 1)
	}
)
