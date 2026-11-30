import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import test from "node:test"
import { pathToFileURL } from "node:url"

const migration = readFileSync(
	new URL("../src/migrations/20261130140000_unapplied_receipts.sql", import.meta.url),
	"utf8"
)

test("unapplied receipt migration does not rewrite existing payments", () => {
	assert.match(migration, /ALTER TABLE sales_payments ALTER COLUMN sales_invoice_id DROP NOT NULL/)
	assert.match(migration, /ADD COLUMN IF NOT EXISTS company_id text/)
	assert.doesNotMatch(migration, /\b(?:UPDATE|DELETE|DROP TABLE|INSERT)\b/i)
})

test(
	"unapplied receipt migration keeps existing rows and can be applied twice",
	{ skip: !process.env.WORKSPACE_TEST_PGLITE_MODULE },
	async t => {
		const { PGlite } = await import(pathToFileURL(process.env.WORKSPACE_TEST_PGLITE_MODULE).href)
		const db = new PGlite()
		t.after(() => db.close())
		await db.exec(`
			CREATE TABLE sales_payments (
				id integer PRIMARY KEY,
				sales_invoice_id integer NOT NULL,
				amount numeric(16,2) NOT NULL
			);
			INSERT INTO sales_payments VALUES (7, 3, 100.00);
		`)
		const before = (await db.query("SELECT * FROM sales_payments")).rows
		await db.exec(migration)
		await db.exec(migration)
		const after = (
			await db.query("SELECT id, sales_invoice_id, amount, company_id FROM sales_payments")
		).rows
		assert.deepEqual(after, [{ id: 7, sales_invoice_id: 3, amount: "100.00", company_id: null }])
		assert.deepEqual(
			after.map(({ company_id, ...row }) => row),
			before
		)
		await db.exec(
			"INSERT INTO sales_payments (id, sales_invoice_id, amount, company_id) VALUES (8, NULL, 50.00, 'company-a')"
		)
		const unapplied = (
			await db.query("SELECT sales_invoice_id, company_id, amount FROM sales_payments WHERE id=8")
		).rows[0]
		assert.equal(unapplied.sales_invoice_id, null)
		assert.equal(unapplied.company_id, "company-a")
		assert.equal(unapplied.amount, "50.00")
	}
)
