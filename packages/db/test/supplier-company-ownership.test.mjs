import assert from "node:assert/strict"
import { spawnSync } from "node:child_process"
import { mkdtempSync, readFileSync, rmSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import test from "node:test"
import { getTableColumns } from "drizzle-orm"
import { getTableConfig } from "drizzle-orm/pg-core"
import pg from "pg"

import { adaptInvoiceTableSql } from "../dist/invoice-schema.js"
import { suppliers } from "../dist/schema.js"

const migration = adaptInvoiceTableSql(
	readFileSync(
		new URL("../src/migrations/20261105090000_supplier_company_ownership.sql", import.meta.url),
		"utf8"
	)
)
const taxMigration = readFileSync(
	new URL("../src/migrations/20261105130000_supplier_tax_documents.sql", import.meta.url),
	"utf8"
)

test("suppliers have indexed company ownership and preserve unresolved legacy rows", () => {
	const columns = getTableColumns(suppliers)
	assert.equal(columns.companyId.name, "company_id")
	assert.equal(columns.companyId.notNull, false)
	const config = getTableConfig(suppliers)
	assert.ok(
		config.indexes.some(
			index =>
				index.config.name === "suppliers_company_name_idx" &&
				index.config.columns[0].name === "company_id"
		)
	)
	assert.ok(config.foreignKeys.some(key => key.reference().columns[0].name === "company_id"))
})

// Set SUPPLIER_TEST_POSTGRES_BIN to a PostgreSQL server bin directory to exercise
// the real migration in a disposable database, without touching the app database.
test(
	"ownership migration backfills only proven owners and remains idempotent",
	{ skip: !process.env.SUPPLIER_TEST_POSTGRES_BIN },
	async () => {
		const bin = process.env.SUPPLIER_TEST_POSTGRES_BIN
		const directory = mkdtempSync(join(tmpdir(), "supplier-ownership-"))
		const data = join(directory, "data")
		const run = (command, args) => {
			const result = spawnSync(join(bin, command), args, { encoding: "utf8" })
			assert.equal(result.status, 0, result.stderr || result.stdout)
		}
		let started = false
		let client
		try {
			run("initdb", ["-D", data, "-A", "trust", "--no-locale", "-U", "postgres"])
			run("pg_ctl", [
				"-D",
				data,
				"-l",
				join(directory, "postgres.log"),
				"-o",
				`-F -k ${directory} -c listen_addresses=''`,
				"-w",
				"start",
			])
			started = true
			client = new pg.Client({ host: directory, user: "postgres", database: "postgres" })
			await client.connect()
			await client.query(`
				CREATE TABLE companies(id text PRIMARY KEY);
				CREATE TABLE suppliers(id integer PRIMARY KEY, supplier_no text, name text, tin text);
				CREATE TABLE ap_purchase_orders(supplier_id integer, company_id text);
				CREATE TABLE purchase_invoice(supplier_id integer, company_id text);
				CREATE TABLE gl_journal_entries(supplier_id integer, company_id text);
				INSERT INTO companies VALUES ('company-a'), ('company-b'), ('quanby-company-demo');
				INSERT INTO suppliers VALUES
					(1, 'A', 'Document owner', null),
					(2, 'B', 'Conflicting owners', null),
					(3, 'C', 'Unknown owner', null),
					(4, 'SUP-003', 'Makati Business Systems Corporation', '456-789-123-000'),
					(5, 'SUP-003', 'Unrelated supplier with matching number', '456-789-123-000'),
					(6, 'D', 'Existing assignment', null),
					(7, 'SUP-004', 'Pacific Office and Janitorial Supplies', '321-654-987-000');
				INSERT INTO ap_purchase_orders VALUES (1, 'company-a'), (2, 'company-a');
				INSERT INTO purchase_invoice VALUES (1, 'company-a'), (2, 'company-b');
				INSERT INTO gl_journal_entries VALUES (1, 'company-a'), (6, 'company-b'), (7, 'company-b');
			`)
			// Emulate schema push adding the column before the custom migration runs.
			await client.query("ALTER TABLE suppliers ADD COLUMN company_id text")
			await client.query("UPDATE suppliers SET company_id = 'company-a' WHERE id = 6")
			await client.query(migration)
			await client.query(migration)
			await client.query(taxMigration)
			await client.query(
				"UPDATE suppliers SET vat_registration = 'Non-VAT', bir_2303_key = 'supplier-documents/test.png' WHERE id = 1"
			)
			await client.query(taxMigration)
			const taxDetails = await client.query(
				"SELECT taxpayer_classification, vat_registration, atc, tax_type_code, bir_2303_key, bir_2303_file_name, bir_2303_mime_type FROM suppliers WHERE id = 1"
			)
			assert.deepEqual(taxDetails.rows[0], {
				taxpayer_classification: null,
				vat_registration: "Non-VAT",
				atc: null,
				tax_type_code: null,
				bir_2303_key: "supplier-documents/test.png",
				bir_2303_file_name: null,
				bir_2303_mime_type: null,
			})
			await client.query(
				"ALTER TABLE suppliers RENAME CONSTRAINT suppliers_company_id_companies_id_fk TO legacy_supplier_company_fk"
			)
			await client.query(migration)
			const constraints = await client.query(
				"SELECT count(*)::integer AS count FROM pg_constraint WHERE conrelid = 'suppliers'::regclass AND contype = 'f'"
			)
			assert.equal(constraints.rows[0].count, 1)
			const result = await client.query("SELECT id, company_id FROM suppliers ORDER BY id")
			assert.deepEqual(result.rows, [
				{ id: 1, company_id: "company-a" },
				{ id: 2, company_id: null },
				{ id: 3, company_id: null },
				{ id: 4, company_id: "quanby-company-demo" },
				{ id: 5, company_id: null },
				{ id: 6, company_id: "company-a" },
				{ id: 7, company_id: null },
			])
			await assert.rejects(
				client.query("UPDATE suppliers SET company_id = 'missing-company' WHERE id = 3"),
				{ code: "23503" }
			)
		} finally {
			await client?.end()
			if (started) run("pg_ctl", ["-D", data, "-w", "stop"])
			rmSync(directory, { recursive: true, force: true })
		}
	}
)
