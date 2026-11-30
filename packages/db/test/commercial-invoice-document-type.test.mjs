import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import test from "node:test"
import { pathToFileURL } from "node:url"

const migration = readFileSync(
	new URL(
		"../src/migrations/20261130120000_add_commercial_invoice_document_type.sql",
		import.meta.url
	),
	"utf8"
)

test("commercial invoice migration only adds an enum value", () => {
	const statements = migration
		.split("\n")
		.filter(line => line.trim() && !line.trim().startsWith("--"))
		.join("\n")
	assert.equal(
		statements,
		"ALTER TYPE series_doc_type ADD VALUE IF NOT EXISTS 'commercial_invoice';"
	)
	assert.doesNotMatch(migration, /\b(?:DROP|UPDATE|DELETE|ALTER TABLE|INSERT)\b/i)
})

test(
	"commercial invoice enum migration applies twice without changing existing rows",
	{ skip: !process.env.WORKSPACE_TEST_PGLITE_MODULE },
	async t => {
		const { PGlite } = await import(pathToFileURL(process.env.WORKSPACE_TEST_PGLITE_MODULE).href)
		const db = new PGlite()
		t.after(() => db.close())
		await db.exec(`
			CREATE TYPE series_doc_type AS ENUM (
				'invoice', 'sales_invoice', 'service_invoice', 'billing_invoice', 'payment_receipt'
			);
			CREATE TABLE sales_invoice (
				id integer PRIMARY KEY,
				document_type series_doc_type NOT NULL,
				invoice_no text NOT NULL,
				net_amount numeric(18,2) NOT NULL
			);
			INSERT INTO sales_invoice VALUES
				(1, 'sales_invoice', '000001', 1120.00),
				(2, 'service_invoice', '000002', 500.00);
		`)
		const before = (await db.query("SELECT * FROM sales_invoice ORDER BY id")).rows
		await db.exec(migration)
		await db.exec(migration)
		const after = (await db.query("SELECT * FROM sales_invoice ORDER BY id")).rows
		assert.deepEqual(after, before)
		const labels = (
			await db.query(
				`SELECT e.enumlabel FROM pg_enum e
				 JOIN pg_type t ON t.oid = e.enumtypid
				 WHERE t.typname = 'series_doc_type'
				 ORDER BY e.enumsortorder`
			)
		).rows.map(row => row.enumlabel)
		assert.deepEqual(labels, [
			"invoice",
			"sales_invoice",
			"service_invoice",
			"billing_invoice",
			"payment_receipt",
			"commercial_invoice",
		])
		await db.exec("INSERT INTO sales_invoice VALUES (3, 'commercial_invoice', '000003', 750.00)")
		const saved = (await db.query("SELECT * FROM sales_invoice ORDER BY id")).rows
		assert.equal(saved.length, 3)
		assert.deepEqual(saved.slice(0, 2), before)
		assert.equal(saved[2].document_type, "commercial_invoice")
		assert.equal(saved[2].net_amount, "750.00")
	}
)
