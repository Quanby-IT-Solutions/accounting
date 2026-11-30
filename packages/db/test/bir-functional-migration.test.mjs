import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import test from "node:test"
import { pathToFileURL } from "node:url"

const migration = readFileSync(
	new URL("../src/migrations/20261130160000_bir_functional_requirements.sql", import.meta.url),
	"utf8"
)

test("BIR functional migration is additive and does not rewrite rows", () => {
	assert.match(migration, /ADD COLUMN IF NOT EXISTS e_invoice_permit_no text/)
	assert.match(migration, /ADD COLUMN IF NOT EXISTS atp_valid_until date/)
	assert.match(migration, /ADD COLUMN IF NOT EXISTS buyer_email text/)
	assert.match(migration, /ADD COLUMN IF NOT EXISTS manual_serial text/)
	assert.match(migration, /CREATE TABLE IF NOT EXISTS branch_document_series/)
	assert.match(migration, /CREATE TABLE IF NOT EXISTS offline_number_blocks/)
	assert.doesNotMatch(migration, /\b(?:UPDATE|DELETE|DROP TABLE|DROP COLUMN|INSERT INTO)\b/i)
})

test(
	"BIR functional migration keeps existing rows and can be applied twice",
	{ skip: !process.env.WORKSPACE_TEST_PGLITE_MODULE },
	async t => {
		const { PGlite } = await import(pathToFileURL(process.env.WORKSPACE_TEST_PGLITE_MODULE).href)
		const db = new PGlite()
		t.after(() => db.close())
		await db.exec(`
			CREATE TABLE companies (
				id text PRIMARY KEY,
				legal_name text NOT NULL,
				branch_code text NOT NULL DEFAULT '00000'
			);
			INSERT INTO companies VALUES ('company-a', 'Existing Co', '00000');
			CREATE TABLE document_series (
				id integer PRIMARY KEY,
				company_id text NOT NULL,
				atp_no text
			);
			INSERT INTO document_series VALUES (1, 'company-a', 'ATP-1');
			CREATE TABLE sales_invoice (
				id integer PRIMARY KEY,
				company_id text NOT NULL,
				receipt_no text NOT NULL,
				gross_amount numeric(16,2) NOT NULL
			);
			INSERT INTO sales_invoice VALUES (4, 'company-a', '000004', 25.00);
		`)
		const before = (await db.query("SELECT id, company_id, receipt_no, gross_amount FROM sales_invoice")).rows
		await db.exec(migration)
		await db.exec(migration)
		const after = (
			await db.query(
				"SELECT id, company_id, receipt_no, gross_amount, buyer_email, manual_serial, buyer_delivery_status FROM sales_invoice"
			)
		).rows
		assert.deepEqual(after, [
			{
				id: 4,
				company_id: "company-a",
				receipt_no: "000004",
				gross_amount: "25.00",
				buyer_email: null,
				manual_serial: null,
				buyer_delivery_status: null,
			},
		])
		assert.deepEqual(
			after.map(({ buyer_email, manual_serial, buyer_delivery_status, ...row }) => row),
			before
		)
		const company = (await db.query("SELECT branch_code, e_invoice_permit_no FROM companies")).rows[0]
		assert.equal(company.branch_code, "00000")
		assert.equal(company.e_invoice_permit_no, null)
		const series = (await db.query("SELECT atp_no, atp_valid_until FROM document_series")).rows[0]
		assert.equal(series.atp_no, "ATP-1")
		assert.equal(series.atp_valid_until, null)
		await db.exec(
			"INSERT INTO branch_document_series (company_id, branch_code, document_type, start_no, next_no, end_no) VALUES ('company-a', '00012', 'sales_invoice', 1, 1, 50)"
		)
		const branchSeries = (await db.query("SELECT branch_code, next_no FROM branch_document_series")).rows[0]
		assert.equal(branchSeries.branch_code, "00012")
		assert.equal(Number(branchSeries.next_no), 1)
	}
)
