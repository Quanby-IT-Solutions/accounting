import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import test from "node:test"
import { getTableColumns } from "drizzle-orm"
import { getTableConfig } from "drizzle-orm/pg-core"

import { companies, documentSeries } from "../dist/schema.js"

test("invoice digit length is a bounded company setting with a six-digit default", () => {
	const columns = getTableColumns(companies)
	assert.equal(columns.invoiceNumberDigits.name, "invoice_number_digits")
	assert.equal(columns.invoiceNumberDigits.columnType, "PgInteger")
	assert.equal(columns.invoiceNumberDigits.default, 6)
	assert.equal(columns.invoiceNumberDigits.notNull, true)
	assert.ok(
		getTableConfig(companies).checks.some(
			check => check.name === "companies_invoice_number_digits_allowed"
		)
	)
})

test("serial counters map twelve-digit PostgreSQL values to safe JavaScript numbers", () => {
	const columns = getTableColumns(documentSeries)
	for (const name of ["startNo", "nextNo", "endNo"]) {
		assert.equal(columns[name].columnType, "PgBigInt53")
		assert.equal(columns[name].mapFromDriverValue("999999999999"), 999_999_999_999)
	}
	assert.equal(columns.nextNo.mapFromDriverValue("1000000000000"), 1_000_000_000_000)
})

test("custom migration adds the setting and widens serial counters without rewriting issued numbers", () => {
	const migration = readFileSync(
		new URL("../src/migrations/20261028100000_invoice_number_digits.sql", import.meta.url),
		"utf8"
	)
	const runner = readFileSync(new URL("../src/apply-custom-migrations.ts", import.meta.url), "utf8")
	assert.match(
		migration,
		/ADD COLUMN IF NOT EXISTS invoice_number_digits integer NOT NULL DEFAULT 6/
	)
	assert.match(migration, /CHECK \(invoice_number_digits BETWEEN 6 AND 12\)/)
	assert.match(migration, /col_description\(/)
	assert.match(migration, /NOT LIKE '%Legacy widths initialized by 20261028100000\.%'/)
	assert.match(migration, /MAX\(length\(series.next_no::text\)\)/)
	assert.match(migration, /MAX\(length\(invoice.invoice_no\)\)/)
	assert.match(migration, /series\.is_primary = true/)
	assert.match(migration, /series\.is_active = true/)
	assert.match(
		migration,
		/series\.document_type IN \('invoice', 'sales_invoice', 'service_invoice', 'billing_invoice'\)/
	)
	assert.match(migration, /COMMENT ON COLUMN companies\.invoice_number_digits IS/)
	for (const column of ["start_no", "next_no", "end_no"]) {
		assert.match(migration, new RegExp(`ALTER COLUMN ${column} TYPE bigint`))
	}
	assert.doesNotMatch(migration, /UPDATE sales_invoices|ALTER TABLE sales_invoices/i)
	assert.match(runner, /20261028100000_invoice_number_digits\.sql/)
})
