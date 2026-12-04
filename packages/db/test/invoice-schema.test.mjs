import assert from "node:assert/strict"
import { spawnSync } from "node:child_process"
import { mkdtempSync, readFileSync, realpathSync, rmSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import test from "node:test"
import { getTableName } from "drizzle-orm"
import pg from "pg"

import { inspectHistoricalSchema } from "../dist/historical-schema.js"
import { adaptInvoiceTableSql, SALES_DOCUMENT_NUMBER_GUARD_SQL } from "../dist/invoice-schema.js"
import * as schema from "../dist/schema.js"

const historicalSql = readFileSync(
	new URL("../src/migrations/20261105140000_historical_transaction_capture.sql", import.meta.url),
	"utf8"
)

test("canonical physical invoice exports are the sole invoice models", () => {
	for (const [table, name] of [
		[schema.salesInvoices, "sales_invoice"],
		[schema.salesInvoiceLines, "sales_invoice_line"],
		[schema.apSupplierInvoices, "purchase_invoice"],
		[schema.apSupplierInvoiceLines, "purchase_invoice_line"],
		[schema.salesPayments, "sales_payments"],
		[schema.apVouchers, "ap_vouchers"],
	])
		assert.equal(getTableName(table), name)
	assert.equal(schema.apPayments, undefined)
	assert.equal(schema.schema.apPayments, undefined)
	for (const name of [
		"apInvoices",
		"apInvoiceLines",
		"arInvoices",
		"arInvoiceLines",
		"arPayments",
		"arCreditMemos",
	]) {
		assert.equal(schema[name], undefined)
		assert.equal(schema.schema[name], undefined)
	}
})

test("historical SQL adaptation changes exact physical identifiers and installs the stable guard without changing archived files", () => {
	const adapted = adaptInvoiceTableSql(historicalSql)
	assert.match(historicalSql, /FROM sales_invoices existing/)
	assert.doesNotMatch(adapted, /\b(?:sales_invoices|ap_supplier_invoices)\b/)
	assert.ok(adapted.includes(SALES_DOCUMENT_NUMBER_GUARD_SQL))
	assert.match(adapted, /TG_RELID::regclass/)
	assert.equal(adaptInvoiceTableSql(adapted), adapted)
	assert.equal(
		adaptInvoiceTableSql(
			"REFERENCES \"sales_invoice_lines\"; FROM public.ap_supplier_invoice_lines; sales_invoices_receipt_idx; sales_invoice_id; 'sales_invoice'"
		),
		"REFERENCES \"sales_invoice_line\"; FROM public.purchase_invoice_line; sales_invoices_receipt_idx; sales_invoice_id; 'sales_invoice'"
	)
	const archiveSql = readFileSync(
		new URL("../src/migrations/20261103130000_transaction_document_archive.sql", import.meta.url),
		"utf8"
	)
	assert.match(
		adaptInvoiceTableSql(archiveSql),
		/transaction_documents_invoice_id_sales_invoices_id_fk REFERENCES public\.sales_invoice\(id\)/
	)
	assert.equal(
		readFileSync(
			new URL(
				"../src/migrations/20261105140000_historical_transaction_capture.sql",
				import.meta.url
			),
			"utf8"
		),
		historicalSql
	)
})

test("explicit historical DDL commands adapt identifiers while application bootstrap expectations use the current schema", () => {
	for (const name of [
		"apply-custom-migrations.ts",
		"apply-qlegal-service-invoice.ts",
		"historical-schema.ts",
	])
		assert.match(
			readFileSync(new URL(`../src/${name}`, import.meta.url), "utf8"),
			/adaptInvoiceTableSql\(/
		)
	for (const name of ["cas-invoice-seed.ts", "cas-invoice-selection.ts", "seed-invoicing.ts"]) {
		const source = readFileSync(new URL(`../src/${name}`, import.meta.url), "utf8")
		assert.doesNotMatch(
			source,
			/\b(?:sales_invoices|sales_invoice_lines|ap_supplier_invoices|ap_supplier_invoice_lines)\b/
		)
	}
})

test(
	"private PostgreSQL invoice renames preserve OIDs, source rows, foreign keys, number controls and active ledgers",
	{
		skip: !process.env.INVOICE_SCHEMA_TEST_POSTGRES_BIN,
	},
	async t => {
		const bin = process.env.INVOICE_SCHEMA_TEST_POSTGRES_BIN
		const directory = mkdtempSync(join(realpathSync(tmpdir()), "invoice-schema-rename-"))
		const data = join(directory, "data")
		const run = (command, args) => {
			const result = spawnSync(join(bin, command), args, { encoding: "utf8" })
			assert.equal(result.status, 0, result.stderr || result.stdout)
		}
		let started = false
		let client
		let competitor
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
			const options = { host: directory, user: "postgres", database: "postgres" }
			client = new pg.Client(options)
			competitor = new pg.Client(options)
			await client.connect()
			await competitor.connect()
			await client.query(`
			CREATE TYPE business_tax_regime AS ENUM('unconfigured','vat','non_vat');
			CREATE TABLE sales_invoices (
			 id serial PRIMARY KEY, company_id text NOT NULL, document_type text NOT NULL DEFAULT 'sales_invoice',
			 invoice_no text, receipt_no text NOT NULL, net_amount numeric(16,2) NOT NULL,
			 record_origin text NOT NULL DEFAULT 'system_issued', source_reference text, source_customer_name text,
			 source_customer_tin text, source_customer_address text, evidence_type text,
			 historical_facts_confirmed boolean NOT NULL DEFAULT false,
			 historical_receivable_confirmed boolean NOT NULL DEFAULT false, document_number_key text
			);
			CREATE TABLE sales_invoice_lines(id serial PRIMARY KEY,sales_invoice_id integer NOT NULL REFERENCES sales_invoices(id) ON DELETE CASCADE,line_no integer NOT NULL,amount numeric(16,2) NOT NULL);
			CREATE TABLE ap_supplier_invoices (
			 id serial PRIMARY KEY,invoice_no text NOT NULL,total_amount numeric(16,2) NOT NULL,
			 historical_record boolean NOT NULL DEFAULT false,historical_buyer_vat_registration_type business_tax_regime,
			 historical_facts_confirmed boolean NOT NULL DEFAULT false,historical_payable_confirmed boolean NOT NULL DEFAULT false
			);
			CREATE TABLE ap_supplier_invoice_lines(id serial PRIMARY KEY,supplier_invoice_id integer NOT NULL REFERENCES ap_supplier_invoices(id) ON DELETE CASCADE,line_no integer NOT NULL,amount numeric(16,2) NOT NULL);
			CREATE TABLE transaction_documents(id integer PRIMARY KEY,invoice_id integer NOT NULL REFERENCES sales_invoices(id) ON DELETE RESTRICT,snapshot jsonb NOT NULL);
			CREATE TABLE ap_vouchers(id integer PRIMARY KEY,supplier_invoice_id integer NOT NULL REFERENCES ap_supplier_invoices(id) ON DELETE RESTRICT);
			CREATE TABLE ap_invoices(id integer PRIMARY KEY,total_amount numeric(16,2) NOT NULL);
			CREATE TABLE ap_invoice_lines(id integer PRIMARY KEY,invoice_id integer NOT NULL REFERENCES ap_invoices(id));
			CREATE TABLE ar_invoices(id integer PRIMARY KEY,total_amount numeric(16,2) NOT NULL);
			CREATE TABLE ar_invoice_lines(id integer PRIMARY KEY,invoice_id integer NOT NULL REFERENCES ar_invoices(id));
			CREATE TABLE ap_payments(id serial PRIMARY KEY,invoice_id integer NOT NULL REFERENCES ap_invoices(id));
			INSERT INTO sales_invoices(company_id,invoice_no,receipt_no,net_amount) VALUES('company-a','000100','SRC100',134000);
			INSERT INTO sales_invoice_lines(sales_invoice_id,line_no,amount) VALUES(1,1,134000);
			INSERT INTO ap_supplier_invoices(invoice_no,total_amount) VALUES('SUP1',44.80);
			INSERT INTO ap_supplier_invoice_lines(supplier_invoice_id,line_no,amount) VALUES(1,1,44.80);
			INSERT INTO transaction_documents VALUES(1,1,'{"immutable":"existing original document"}');
			INSERT INTO ap_vouchers VALUES(1,1);
			INSERT INTO ap_invoices VALUES(1,20),(2,30);
			INSERT INTO ap_invoice_lines VALUES(1,1),(2,1),(3,2);
			INSERT INTO ar_invoices VALUES(1,40);
			INSERT INTO ar_invoice_lines VALUES(1,1);
		`)
			const keySql = historicalSql.match(
				/CREATE OR REPLACE FUNCTION accounting_document_number_key\(value text\)[\s\S]*?\$\$;/
			)[0]
			const oldGuard = historicalSql.match(
				/CREATE OR REPLACE FUNCTION protect_sales_document_number\(\)[\s\S]*?\$\$;/
			)[0]
			await client.query(keySql)
			await client.query(oldGuard)
			await client.query(
				"CREATE TRIGGER sales_document_number_guard BEFORE INSERT OR UPDATE OF company_id,document_type,invoice_no,receipt_no ON sales_invoices FOR EACH ROW EXECUTE FUNCTION protect_sales_document_number()"
			)
			const sourceTables = [
				"sales_invoices",
				"sales_invoice_lines",
				"ap_supplier_invoices",
				"ap_supplier_invoice_lines",
				"transaction_documents",
				"ap_vouchers",
				"ap_invoices",
				"ap_invoice_lines",
				"ar_invoices",
				"ar_invoice_lines",
			]
			const sources = new Map()
			for (const table of sourceTables)
				sources.set(
					table,
					(await client.query(`SELECT to_jsonb(t) AS value FROM ${table} t ORDER BY id`)).rows
				)
			const identity = async () =>
				(
					await client.query(`
			SELECT c.oid::text,c.relkind FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace
			WHERE n.nspname='public' AND c.relname NOT LIKE 'ap_payments%' ORDER BY c.oid;
		`)
				).rows
			const foreignKeys = async () =>
				(
					await client.query(
						"SELECT oid::text,conrelid::text,confrelid::text,conkey,confkey FROM pg_constraint WHERE contype='f' AND conrelid<>'ap_payments'::regclass ORDER BY oid"
					)
				).rows
			const beforeOids = await identity()
			const beforeFks = await foreignKeys()
			const beforeTrigger = (
				await client.query(
					"SELECT oid::text,tgrelid::text,tgfoid::text FROM pg_trigger WHERE tgname='sales_document_number_guard'"
				)
			).rows
			const beforeSequence = (
				await client.query("SELECT pg_get_serial_sequence('sales_invoices','id') AS sequence")
			).rows[0].sequence
			await t.test(
				"the canonical guard also protects the legacy table name before cutover",
				async () => {
					await client.query("BEGIN")
					try {
						await client.query(SALES_DOCUMENT_NUMBER_GUARD_SQL)
						await client.query("SAVEPOINT duplicate_test")
						await assert.rejects(
							client.query(
								"INSERT INTO sales_invoices(company_id,document_type,invoice_no,receipt_no,net_amount) VALUES('company-a','invoice','100','TRY100',1)"
							),
							{ code: "23505" }
						)
						await client.query("ROLLBACK TO SAVEPOINT duplicate_test")
					} finally {
						await client.query("ROLLBACK")
					}
				}
			)
			await t.test(
				"the atomic schema-only cutover retains table/trigger identities, rows and active ledgers",
				async () => {
					await client.query("BEGIN")
					try {
						await client.query("SET LOCAL lock_timeout='3s'")
						await client.query(
							"LOCK TABLE sales_invoices,sales_invoice_lines,ap_supplier_invoices,ap_supplier_invoice_lines,ap_payments IN ACCESS EXCLUSIVE MODE"
						)
						await client.query(SALES_DOCUMENT_NUMBER_GUARD_SQL)
						await client.query(
							"ALTER TABLE sales_invoices RENAME TO sales_invoice; ALTER TABLE sales_invoice_lines RENAME TO sales_invoice_line; ALTER TABLE ap_supplier_invoices RENAME TO purchase_invoice; ALTER TABLE ap_supplier_invoice_lines RENAME TO purchase_invoice_line;"
						)
						assert.equal(
							(await client.query("SELECT count(*)::int AS count FROM ap_payments")).rows[0].count,
							0
						)
						await client.query("DROP TABLE ap_payments RESTRICT")
						await client.query("COMMIT")
					} catch (error) {
						await client.query("ROLLBACK")
						throw error
					}
					assert.deepEqual(await identity(), beforeOids)
					const afterFks = (
						await client.query(
							"SELECT oid::text,conrelid::text,confrelid::text,conkey,confkey FROM pg_constraint WHERE contype='f' ORDER BY oid"
						)
					).rows
					assert.deepEqual(afterFks, beforeFks)
					assert.deepEqual(
						(
							await client.query(
								"SELECT oid::text,tgrelid::text,tgfoid::text FROM pg_trigger WHERE tgname='sales_document_number_guard'"
							)
						).rows,
						beforeTrigger
					)
					assert.equal(
						(await client.query("SELECT pg_get_serial_sequence('sales_invoice','id') AS sequence"))
							.rows[0].sequence,
						beforeSequence
					)
					for (const [oldName, rows] of sources)
						assert.deepEqual(
							(
								await client.query(
									`SELECT to_jsonb(t) AS value FROM ${adaptInvoiceTableSql(oldName)} t ORDER BY id`
								)
							).rows,
							rows
						)
					assert.equal(
						(await client.query("SELECT to_regclass('public.ap_payments') AS relation")).rows[0]
							.relation,
						null
					)
				}
			)
			await t.test(
				"adapted historical repair inspects the renamed schema without changing existing source values",
				async () => {
					await client.query(adaptInvoiceTableSql(historicalSql))
					assert.equal((await inspectHistoricalSchema(client)).status, "ready")
					for (const [oldName, rows] of sources)
						assert.deepEqual(
							(
								await client.query(
									`SELECT to_jsonb(t) AS value FROM ${adaptInvoiceTableSql(oldName)} t ORDER BY id`
								)
							).rows,
							rows
						)
				}
			)
			await t.test(
				"numeric aliases remain blocked and historical unknown numbers remain draftable after renaming",
				async () => {
					await assert.rejects(
						client.query(
							"INSERT INTO sales_invoice(company_id,document_type,invoice_no,receipt_no,net_amount) VALUES('company-a','invoice','100','TRY100',1)"
						),
						{ code: "23505" }
					)
					await client.query(
						"INSERT INTO sales_invoice(company_id,invoice_no,receipt_no,net_amount) VALUES('company-b','100','OTHER-COMPANY',1)"
					)
					await client.query(
						"INSERT INTO sales_invoice(company_id,record_origin,invoice_no,receipt_no,net_amount) VALUES('company-a','historical',NULL,'UNCONFIRMED1',1),('company-a','historical',NULL,'UNCONFIRMED2',1)"
					)
					assert.deepEqual(
						(
							await client.query(
								"SELECT document_number_key FROM sales_invoice WHERE receipt_no LIKE 'UNCONFIRMED%' ORDER BY id"
							)
						).rows,
						[{ document_number_key: null }, { document_number_key: null }]
					)
				}
			)
			await t.test(
				"concurrent padded aliases produce one source record after the rename",
				async () => {
					await client.query("BEGIN")
					await client.query(
						"INSERT INTO sales_invoice(company_id,document_type,invoice_no,receipt_no,net_amount) VALUES('company-a','invoice','000333','CONCURRENT-A',10)"
					)
					const pid = (await competitor.query("SELECT pg_backend_pid() AS pid")).rows[0].pid
					const second = competitor
						.query(
							"INSERT INTO sales_invoice(company_id,document_type,invoice_no,receipt_no,net_amount) VALUES('company-a','sales_invoice','333','CONCURRENT-B',10)"
						)
						.then(
							value => ({ value }),
							error => ({ error })
						)
					let blocked = false
					for (let attempt = 0; attempt < 100; attempt++) {
						await client.query("SELECT pg_stat_clear_snapshot()")
						blocked =
							(
								await client.query(
									"SELECT wait_event='advisory' AS blocked FROM pg_stat_activity WHERE pid=$1",
									[pid]
								)
							).rows[0]?.blocked === true
						if (blocked) break
						await new Promise(resolve => setTimeout(resolve, 5))
					}
					await client.query("COMMIT")
					const result = await second
					assert.equal(blocked, true, "second writer must wait on the shared source-number lock")
					assert.equal(result.error?.code, "23505")
					assert.equal(
						(
							await client.query(
								"SELECT count(*)::int AS count FROM sales_invoice WHERE company_id='company-a' AND accounting_document_number_key(invoice_no)='333'"
							)
						).rows[0].count,
						1
					)
				}
			)
		} finally {
			await client?.query("ROLLBACK").catch(() => undefined)
			await competitor?.end()
			await client?.end()
			if (started) run("pg_ctl", ["-D", data, "-m", "immediate", "-w", "stop"])
			rmSync(directory, { recursive: true, force: true })
		}
	}
)
