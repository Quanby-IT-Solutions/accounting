import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import test from "node:test"
import { pathToFileURL } from "node:url"
import { getTableConfig } from "drizzle-orm/pg-core"

import { apSupplierInvoices } from "../dist/schema.js"

const migration = readFileSync(
	new URL("../src/migrations/20261109140000_purchase_invoice_atc.sql", import.meta.url),
	"utf8"
)

test("AP ATC metadata remains a nullable text column with an explicit deployment migration", () => {
	const table = getTableConfig(apSupplierInvoices)
	assert.equal(table.name, "purchase_invoice")
	const atc = table.columns.find(column => column.name === "atc")
	assert.ok(atc)
	assert.equal(atc.notNull, false)
	assert.equal(atc.getSQLType(), "text")
	const runner = readFileSync(new URL("../src/apply-custom-migrations.ts", import.meta.url), "utf8")
	assert.ok(runner.includes("20261109140000_purchase_invoice_atc.sql"))
})

test(
	"ATC migration is idempotent and preserves existing invoice amounts, status and ATC values",
	{ skip: !process.env.WORKSPACE_TEST_PGLITE_MODULE },
	async t => {
		const { PGlite } = await import(pathToFileURL(process.env.WORKSPACE_TEST_PGLITE_MODULE).href)
		const db = new PGlite()
		t.after(() => db.close())
		await db.exec(`CREATE TABLE purchase_invoice (
		id integer PRIMARY KEY, company_id text NOT NULL, invoice_no text NOT NULL,
		gross_amount numeric(18,2) NOT NULL, tax_amount numeric(18,2) NOT NULL, status text NOT NULL
	);
	INSERT INTO purchase_invoice VALUES
		(1,'client-a','SUP-001',1120.00,120.00,'Posted'),
		(2,'client-b','SUP-002',500.00,0.00,'Draft');`)
		const before = (await db.query("SELECT * FROM purchase_invoice ORDER BY id")).rows
		await db.exec(migration)
		let rows = (await db.query("SELECT * FROM purchase_invoice ORDER BY id")).rows
		assert.deepEqual(
			rows.map(({ atc, ...row }) => row),
			before
		)
		assert.deepEqual(
			rows.map(row => row.atc),
			[null, null]
		)
		await db.query("UPDATE purchase_invoice SET atc=$1 WHERE id=1", ["WI010"])
		await db.exec(migration)
		rows = (await db.query("SELECT * FROM purchase_invoice ORDER BY id")).rows
		assert.deepEqual(
			rows.map(({ atc, ...row }) => row),
			before
		)
		assert.deepEqual(
			rows.map(row => row.atc),
			["WI010", null]
		)
		await db.exec(
			"INSERT INTO purchase_invoice (id,company_id,invoice_no,gross_amount,tax_amount,status) VALUES (3,'client-a','SUP-003',750,0,'Draft')"
		)
		assert.equal((await db.query("SELECT atc FROM purchase_invoice WHERE id=3")).rows[0].atc, null)
	}
)
