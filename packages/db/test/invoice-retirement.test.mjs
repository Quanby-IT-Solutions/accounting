import assert from "node:assert/strict"
import { spawnSync } from "node:child_process"
import { createHash } from "node:crypto"
import { mkdtempSync, realpathSync, rmSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import test from "node:test"
import { getTableColumns } from "drizzle-orm"
import { getTableConfig } from "drizzle-orm/pg-core"
import pg from "pg"

import { parseInvoiceRetirementArguments } from "../dist/invoice-retirement-command.js"
import {
	assertInvoiceRetirementPushReady,
	LEGACY_INVOICE_TABLES,
	RETIRED_ACCOUNTING_RECORDS_DDL,
	runInvoiceRetirement,
} from "../dist/invoice-retirement.js"
import {
	apSupplierInvoiceLines,
	retiredAccountingRecords,
	salesInvoiceLines,
	taxComputationRecords,
} from "../dist/schema.js"

test("canonical filing metadata and tax ownership remain nullable and independent from invoice VAT", () => {
	for (const table of [salesInvoiceLines, apSupplierInvoiceLines]) {
		const columns = getTableColumns(table)
		assert.equal(columns.filingTaxTypeId.notNull, false)
		assert.equal(columns.filingTaxTypeId.default, undefined)
		assert.equal(columns.filingAccountCode.notNull, false)
		assert.ok(
			getTableConfig(table).foreignKeys.some(
				fk => fk.reference().columns[0] === columns.filingTaxTypeId && fk.onDelete === "restrict"
			)
		)
	}
	const columns = getTableColumns(taxComputationRecords)
	assert.equal(columns.companyId.notNull, false)
	assert.equal(columns.companyId.default, undefined)
	assert.ok(
		getTableConfig(taxComputationRecords).indexes.some(
			i => i.config.name === "tax_computation_company_period_idx"
		)
	)
	const archive = getTableConfig(retiredAccountingRecords)
	assert.deepEqual(
		archive.primaryKeys[0].columns.map(c => c.name),
		["source_table", "source_record_id"]
	)
	assert.ok(archive.checks.some(c => c.name === "retired_accounting_record_payload_check"))
})

test("retirement requires a reviewed apply target/plan before connecting and exposes a read-only CLI default", async () => {
	const live = rows => ({
		async query() {
			return { rows }
		},
	})
	const allLegacy = LEGACY_INVOICE_TABLES.map(name => ({ name }))
	// Kept legacy tables are excluded from schema push, so push may proceed.
	assert.deepEqual(await assertInvoiceRetirementPushReady(live(allLegacy)), {
		preservedLegacyTables: [...LEGACY_INVOICE_TABLES],
	})
	assert.deepEqual(await assertInvoiceRetirementPushReady(live([])), {
		preservedLegacyTables: [],
	})
	// Any live legacy table that push would still manage fails closed.
	await assert.rejects(assertInvoiceRetirementPushReady(live(allLegacy), []), {
		code: "INVOICE_RETIREMENT_REQUIRED_BEFORE_SCHEMA_PUSH",
	})
	await assert.rejects(
		assertInvoiceRetirementPushReady(live([{ name: "ar_invoices" }]), ["ap_invoices"]),
		{ code: "INVOICE_RETIREMENT_REQUIRED_BEFORE_SCHEMA_PUSH" }
	)
	await assert.rejects(assertInvoiceRetirementPushReady(live(undefined)), {
		code: "INVOICE_RETIREMENT_REQUIRED_BEFORE_SCHEMA_PUSH",
	})
	assert.equal(parseInvoiceRetirementArguments([]).apply, false)
	assert.throws(() => parseInvoiceRetirementArguments(["--apply"]), {
		code: "INVOICE_RETIREMENT_REVIEWED_PLAN_REQUIRED",
	})
	assert.throws(() => parseInvoiceRetirementArguments(["--archive-only"]), {
		code: "INVOICE_RETIREMENT_REVIEWED_PLAN_REQUIRED",
	})
	assert.throws(() => parseInvoiceRetirementArguments(["--archive-only", "--apply"]), {
		code: "INVOICE_RETIREMENT_MODES_EXCLUSIVE",
	})
	const archiveOptions = parseInvoiceRetirementArguments([
		"--archive-only",
		"--expected-database",
		"private",
		"--approved-plan",
		"reviewed.json",
	])
	assert.equal(archiveOptions.archiveOnly, true)
	assert.equal(archiveOptions.apply, false)
	assert.throws(() => parseInvoiceRetirementArguments(["--approved-plan", "private.json"]), {
		code: "INVOICE_RETIREMENT_INVALID_ARGUMENTS",
	})
	let connected = false
	await assert.rejects(
		runInvoiceRetirement(
			{
				async connect() {
					connected = true
				},
			},
			{ apply: true, expectedDatabase: "private" }
		),
		{ code: "INVOICE_RETIREMENT_REVIEWED_PLAN_REQUIRED" }
	)
	assert.equal(connected, false)
	await assert.rejects(
		runInvoiceRetirement(
			{
				async connect() {
					connected = true
				},
			},
			{ archiveOnly: true, expectedDatabase: "private" }
		),
		{ code: "INVOICE_RETIREMENT_REVIEWED_PLAN_REQUIRED" }
	)
	await assert.rejects(
		runInvoiceRetirement(
			{
				async connect() {
					connected = true
				},
			},
			{ archiveOnly: true, apply: true }
		),
		{ code: "INVOICE_RETIREMENT_MODES_EXCLUSIVE" }
	)
	assert.equal(connected, false)
	const help = spawnSync(
		process.execPath,
		[new URL("../dist/invoice-retirement-command.js", import.meta.url).pathname, "--help"],
		{ encoding: "utf8", env: {} }
	)
	assert.equal(help.status, 0)
	assert.match(help.stdout, /read-only inspection/)
	assert.doesNotMatch(RETIRED_ACCOUNTING_RECORDS_DDL, /\bCASCADE\b/)
})

test(
	"private PostgreSQL losslessly archives retired models without inventing invoices, payments, tax or ownership",
	{ skip: !process.env.INVOICE_RETIREMENT_TEST_POSTGRES_BIN },
	async t => {
		const bin = process.env.INVOICE_RETIREMENT_TEST_POSTGRES_BIN
		const directory = mkdtempSync(join(realpathSync(tmpdir()), "invoice-retirement-"))
		const data = join(directory, "data")
		const run = (command, args) => {
			const r = spawnSync(join(bin, command), args, { encoding: "utf8" })
			assert.equal(r.status, 0, r.stderr || r.stdout)
		}
		let started = false,
			admin,
			counter = 0
		const clients = []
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
			admin = new pg.Client({ host: directory, user: "postgres", database: "postgres" })
			await admin.connect()
			async function fixture() {
				const name = `retirement_${counter++}`
				await admin.query(`CREATE DATABASE ${name}`)
				const options = { host: directory, user: "postgres", database: name }
				const client = new pg.Client(options)
				clients.push(client)
				await client.connect()
				await client.query(`
			CREATE TABLE companies(id text PRIMARY KEY); INSERT INTO companies VALUES('owner-a'),('owner-b');
			CREATE TABLE suppliers(id integer PRIMARY KEY,company_id text REFERENCES companies(id)); INSERT INTO suppliers VALUES(1,'owner-a');
			CREATE TABLE customers(id integer PRIMARY KEY,company_id text REFERENCES companies(id)); INSERT INTO customers VALUES(1,'owner-b');
			CREATE TABLE tax_types(id integer PRIMARY KEY,code text,rate numeric(10,4)); INSERT INTO tax_types VALUES(1,'VAT',12.0000),(2,'EWT',2.0000),(3,'OPT',3.0000);
			CREATE TABLE sales_invoice(id integer PRIMARY KEY,company_id text REFERENCES companies(id),amount numeric(16,2)); INSERT INTO sales_invoice VALUES(1,'owner-a',100);
			CREATE TABLE sales_invoice_line(id integer PRIMARY KEY,sales_invoice_id integer REFERENCES sales_invoice(id),filing_tax_type_id integer,filing_account_code text); INSERT INTO sales_invoice_line VALUES(1,1,NULL,NULL);
			CREATE TABLE purchase_invoice(id integer PRIMARY KEY,amount numeric(16,2)); INSERT INTO purchase_invoice VALUES(1,112);
			CREATE TABLE purchase_invoice_line(id integer PRIMARY KEY,supplier_invoice_id integer REFERENCES purchase_invoice(id)); INSERT INTO purchase_invoice_line VALUES(1,1);
			CREATE TABLE sales_payments(id integer PRIMARY KEY,sales_invoice_id integer REFERENCES sales_invoice(id),amount numeric(16,2)); INSERT INTO sales_payments VALUES(1,1,20);
			CREATE TABLE ap_vouchers(id integer PRIMARY KEY,supplier_invoice_id integer REFERENCES purchase_invoice(id),amount numeric(16,2)); INSERT INTO ap_vouchers VALUES(1,1,25);
			CREATE TABLE journal_batches(id integer PRIMARY KEY,company_id text,source_module text,source_document_type text,source_record_id text,journal_entry_id integer); INSERT INTO journal_batches VALUES(2,NULL,'accounts-payable','transaction','OLD-AP2',3),(3,'owner-a','accounts-payable','ap_supplier_invoice','1',4);
			CREATE TABLE tax_computation_records(id integer PRIMARY KEY,company_id text,amount numeric(16,2)); INSERT INTO tax_computation_records VALUES(1,NULL,6000);
			CREATE TABLE audit_logs(id serial PRIMARY KEY,company_id text,user_id text,action text,module text,entity_name text,entity_id text,activity text,new_values jsonb);
			CREATE TABLE ap_invoices(id integer PRIMARY KEY,invoice_no text,supplier_id integer REFERENCES suppliers(id),status text,total_amount numeric(16,2)); INSERT INTO ap_invoices VALUES(1,'OLD-AP1',1,'For Payment',130000),(2,'OLD-AP2',1,'Paid',30000);
			CREATE TABLE ap_invoice_lines(id integer PRIMARY KEY,invoice_id integer REFERENCES ap_invoices(id),tax_type_id integer REFERENCES tax_types(id),account_code text,line_total numeric(16,2),remarks text); INSERT INTO ap_invoice_lines VALUES(1,1,1,'5020',50000,'original VAT metadata'),(2,1,2,'5030',80000,'original EWT metadata'),(3,2,1,'5020',30000,NULL);
			CREATE TABLE ar_invoices(id integer PRIMARY KEY,invoice_no text,customer_id integer REFERENCES customers(id),source_sales_invoice_id integer REFERENCES sales_invoice(id),status text,total_amount numeric(16,2)); INSERT INTO ar_invoices VALUES(1,'OLD-AR1',NULL,NULL,'Overdue',100000);
			CREATE TABLE ar_invoice_lines(id integer PRIMARY KEY,invoice_id integer REFERENCES ar_invoices(id),tax_type_id integer REFERENCES tax_types(id),account_code text,line_total numeric(16,2)); INSERT INTO ar_invoice_lines VALUES(1,1,3,'4020',100000);
			CREATE TABLE ar_payments(id integer PRIMARY KEY,invoice_id integer REFERENCES ar_invoices(id),amount numeric(16,2),receipt_no text); INSERT INTO ar_payments VALUES(1,1,10,'OLD-CASH');
			CREATE TABLE ar_credit_memos(id integer PRIMARY KEY,invoice_id integer REFERENCES ar_invoices(id),amount numeric(16,2),reason text); INSERT INTO ar_credit_memos VALUES(1,1,5,'Original memo');
			`)
				for (const table of [
					"journal_entries",
					"journal_entry_lines",
					"gl_journal_entries",
					"gl_journal_entry_lines",
					"journal_batch_lines",
					"journal_batch_audit_events",
					"looseleaf_source_documents",
				])
					await client.query(
						`CREATE TABLE ${table}(id integer PRIMARY KEY,payload jsonb);INSERT INTO ${table} VALUES(1,'{"unchanged":true}')`
					)
				const original = {}
				for (const table of LEGACY_INVOICE_TABLES)
					original[table] = (
						await client.query(
							`SELECT row_to_json(t)::text AS record_json FROM ${table} t ORDER BY id`
						)
					).rows.map(r => r.record_json)
				const plan = await runInvoiceRetirement(new pg.Client(options))
				const state = { client, options, original, plan }
				return Object.assign(state, {
					archive: () =>
						runInvoiceRetirement(new pg.Client(options), {
							archiveOnly: true,
							expectedDatabase: name,
							approvedSources: state.plan.sourceState,
						}),
					apply: () =>
						runInvoiceRetirement(new pg.Client(options), {
							apply: true,
							expectedDatabase: name,
							approvedSources: state.plan.sourceState,
						}),
				})
			}
			async function stillLive(f) {
				for (const table of LEGACY_INVOICE_TABLES)
					assert.equal(
						(await f.client.query("SELECT to_regclass($1) AS relation", [table])).rows[0].relation,
						table
					)
			}
			await t.test(
				"default inspection retains every live row and reports unresolved AR ownership",
				async () => {
					const f = await fixture()
					assert.equal(f.plan.applied, false)
					assert.equal(f.plan.status, "pending")
					assert.equal(f.plan.ownership.find(r => r.sourceTable === "ar_invoices").companyId, null)
					assert.equal(
						f.plan.ownership.find(r => r.sourceTable === "ap_invoices").companyId,
						"owner-a"
					)
					assert.equal(
						(await f.client.query("SELECT to_regclass('retired_accounting_records') AS relation"))
							.rows[0].relation,
						null
					)
					await stillLive(f)
				}
			)
			await t.test("source changes invalidate approval before archival or drops", async () => {
				const f = await fixture()
				await f.client.query("UPDATE ap_invoices SET total_amount=130001 WHERE id=1")
				await assert.rejects(f.apply(), { code: "INVOICE_RETIREMENT_SOURCE_CHANGED" })
				await stillLive(f)
				assert.equal(
					(await f.client.query("SELECT to_regclass('retired_accounting_records') AS relation"))
						.rows[0].relation,
					null
				)
			})
			await t.test(
				"archive-only preserves all six live tables and exactly seven source rows, and later retirement reuses the archive",
				async () => {
					const f = await fixture()
					await f.client.query("DELETE FROM ar_payments; DELETE FROM ar_credit_memos")
					f.original.ar_payments = []
					f.original.ar_credit_memos = []
					f.plan = await runInvoiceRetirement(new pg.Client(f.options))
					const result = await f.archive()
					assert.equal(result.status, "archived")
					assert.equal(result.applied, true)
					assert.equal(result.archivedRows, 7)
					await stillLive(f)
					for (const table of LEGACY_INVOICE_TABLES) {
						assert.deepEqual(
							(
								await f.client.query(
									`SELECT row_to_json(t)::text AS value FROM ${table} t ORDER BY id`
								)
							).rows.map(r => r.value),
							f.original[table]
						)
						assert.deepEqual(
							(
								await f.client.query(
									"SELECT record_json FROM retired_accounting_records WHERE source_table=$1 ORDER BY(source_record_id)::integer",
									[table]
								)
							).rows.map(r => r.record_json),
							f.original[table]
						)
					}
					const snapshots = async () =>
						(
							await f.client.query(
								"SELECT row_to_json(t)::text AS value FROM retired_accounting_records t ORDER BY source_table,source_record_id"
							)
						).rows
					const originalArchive = await snapshots()
					await assert.rejects(
						f.client.query("UPDATE retired_accounting_records SET archive_reason=archive_reason"),
						{ code: "55000" }
					)
					assert.equal((await f.archive()).archivedRows, 0)
					assert.deepEqual(await snapshots(), originalArchive)
					assert.equal(
						(await f.client.query("SELECT count(*)::int AS count FROM audit_logs")).rows[0].count,
						1
					)
					assert.equal(
						(await f.client.query("SELECT new_values->>'status' AS status FROM audit_logs")).rows[0]
							.status,
						"archive-awaiting-cutover"
					)
					assert.equal((await f.apply()).status, "retired")
					assert.deepEqual(await snapshots(), originalArchive)
					for (const table of LEGACY_INVOICE_TABLES)
						assert.equal(
							(await f.client.query("SELECT to_regclass($1) AS relation", [table])).rows[0]
								.relation,
							null
						)
					assert.deepEqual(
						(
							await f.client.query(
								"SELECT new_values->>'status' AS status FROM audit_logs ORDER BY id"
							)
						).rows.map(r => r.status),
						["archive-awaiting-cutover", "retired"]
					)
				}
			)
			await t.test(
				"changed live sources cannot overwrite an archive-only snapshot even after a fresh review",
				async () => {
					const f = await fixture()
					await f.archive()
					const archive = (
						await f.client.query(
							"SELECT record_json FROM retired_accounting_records WHERE source_table='ap_invoices' AND source_record_id='1'"
						)
					).rows[0].record_json
					await f.client.query("UPDATE ap_invoices SET total_amount=130001 WHERE id=1")
					await assert.rejects(f.archive(), { code: "INVOICE_RETIREMENT_SOURCE_CHANGED" })
					f.plan = await runInvoiceRetirement(new pg.Client(f.options))
					await assert.rejects(f.archive(), { code: "INVOICE_RETIREMENT_ARCHIVE_CONFLICT" })
					assert.equal(
						(
							await f.client.query(
								"SELECT record_json FROM retired_accounting_records WHERE source_table='ap_invoices' AND source_record_id='1'"
							)
						).rows[0].record_json,
						archive
					)
					await stillLive(f)
					assert.equal(
						(await f.client.query("SELECT count(*)::int AS count FROM audit_logs")).rows[0].count,
						1
					)
				}
			)
			await t.test("conflicting direct ownership links block all changes", async () => {
				const f = await fixture()
				await f.client.query(
					"UPDATE ar_invoices SET customer_id=1,source_sales_invoice_id=1 WHERE id=1"
				)
				f.plan = await runInvoiceRetirement(new pg.Client(f.options))
				await assert.rejects(f.apply(), { code: "INVOICE_RETIREMENT_OWNERSHIP_CONFLICT" })
				await stillLive(f)
			})
			await t.test("tax catalog or owner changes invalidate the reviewed provenance", async () => {
				const f = await fixture()
				await f.client.query("UPDATE tax_types SET rate=9 WHERE id=2")
				await assert.rejects(f.apply(), { code: "INVOICE_RETIREMENT_SOURCE_CHANGED" })
				await stillLive(f)
			})
			await t.test("external foreign keys fail closed rather than being cascaded", async () => {
				const f = await fixture()
				await f.client.query(
					"CREATE TABLE external_ref(id integer PRIMARY KEY,legacy_id integer REFERENCES ap_invoices(id));INSERT INTO external_ref VALUES(1,1)"
				)
				await assert.rejects(f.apply(), { code: "INVOICE_RETIREMENT_EXTERNAL_REFERENCE" })
				await stillLive(f)
			})
			await t.test(
				"a later RESTRICT failure rolls back earlier table drops and archive writes",
				async () => {
					const f = await fixture()
					await f.client.query("CREATE VIEW old_report AS SELECT id FROM ap_invoices")
					await assert.rejects(f.apply(), { code: "INVOICE_RETIREMENT_FAILED" })
					await stillLive(f)
					assert.equal(
						(await f.client.query("SELECT to_regclass('retired_accounting_records') AS relation"))
							.rows[0].relation,
						null
					)
				}
			)
			await t.test("an existing different source snapshot is never overwritten", async () => {
				const f = await fixture()
				await f.client.query(RETIRED_ACCOUNTING_RECORDS_DDL)
				const raw = '{"id":1,"different":"original retained"}'
				const hash = createHash("sha256").update(raw).digest("hex")
				await f.client.query(
					"INSERT INTO retired_accounting_records(source_table,source_record_id,record_json,record_data,record_sha256,ownership_evidence,archive_reason,archived_by) VALUES('ap_invoices','1',$1::text,$1::text::jsonb,$2,'{}','prior archive',current_user)",
					[raw, hash]
				)
				await assert.rejects(f.apply(), { code: "INVOICE_RETIREMENT_ARCHIVE_CONFLICT" })
				await stillLive(f)
				assert.equal(
					(await f.client.query("SELECT record_json FROM retired_accounting_records")).rows[0]
						.record_json,
					raw
				)
			})
			await t.test(
				"an identical existing archive is retained without changing original archive attribution",
				async () => {
					const f = await fixture()
					await f.client.query(RETIRED_ACCOUNTING_RECORDS_DDL)
					const raw = f.original.ap_invoices[0],
						hash = createHash("sha256").update(raw).digest("hex")
					const evidence = f.plan.ownership.find(
						r => r.sourceTable === "ap_invoices" && r.sourceRecordId === "1"
					).evidence
					await f.client.query(
						"INSERT INTO retired_accounting_records(source_table,source_record_id,company_id,record_json,record_data,record_sha256,ownership_evidence,archive_reason,archived_by,archived_at) VALUES('ap_invoices','1','owner-a',$1::text,$1::text::jsonb,$2,$3::jsonb,'Exact duplicate invoice source evidence preserved for later reconciliation.','original-operator','2020-01-01T00:00:00Z')",
						[raw, hash, JSON.stringify(evidence)]
					)
					assert.equal((await f.apply()).applied, true)
					const original = (
						await f.client.query(
							"SELECT archived_by,archived_at FROM retired_accounting_records WHERE source_table='ap_invoices' AND source_record_id='1'"
						)
					).rows[0]
					assert.equal(original.archived_by, "original-operator")
					assert.equal(original.archived_at.toISOString(), "2020-01-01T00:00:00.000Z")
				}
			)
			await t.test(
				"successful retirement is lossless, immutable, tenant-aware, idempotent and creates no financial transactions",
				async () => {
					const f = await fixture()
					const before = (
						await f.client.query("SELECT row_to_json(t) AS row FROM journal_batches t ORDER BY id")
					).rows
					assert.equal((await f.apply()).applied, true)
					for (const table of LEGACY_INVOICE_TABLES) {
						assert.equal(
							(await f.client.query("SELECT to_regclass($1) AS relation", [table])).rows[0]
								.relation,
							null
						)
						assert.deepEqual(
							(
								await f.client.query(
									"SELECT record_json FROM retired_accounting_records WHERE source_table=$1 ORDER BY(source_record_id)::integer",
									[table]
								)
							).rows.map(r => r.record_json),
							f.original[table]
						)
					}
					assert.equal(
						(
							await f.client.query(
								"SELECT company_id FROM retired_accounting_records WHERE source_table='ar_invoices'"
							)
						).rows[0].company_id,
						null
					)
					const provenance = (
						await f.client.query(
							"SELECT ownership_evidence FROM retired_accounting_records WHERE source_table='ap_invoices' AND source_record_id='2'"
						)
					).rows[0].ownership_evidence
					assert.deepEqual(
						provenance.exactReferenceJournalBatches.map(r => r.batchId),
						[2]
					)
					assert.equal(provenance.exactReferenceJournalBatches[0].companyId, null)
					const filing = (
						await f.client.query(
							"SELECT ownership_evidence FROM retired_accounting_records WHERE source_table='ap_invoice_lines' AND source_record_id='2'"
						)
					).rows[0].ownership_evidence.filingTaxTypeSnapshot
					assert.equal(filing.id, 2)
					assert.match(filing.recordJson, /2\.0000/)
					assert.deepEqual(
						(
							await f.client.query(
								"SELECT row_to_json(t) AS row FROM journal_batches t ORDER BY id"
							)
						).rows,
						before
					)
					assert.equal(
						(await f.client.query("SELECT count(*)::int AS count FROM sales_invoice")).rows[0]
							.count,
						1
					)
					assert.equal(
						(await f.client.query("SELECT count(*)::int AS count FROM sales_payments")).rows[0]
							.count,
						1
					)
					assert.equal(
						(await f.client.query("SELECT company_id FROM tax_computation_records")).rows[0]
							.company_id,
						null
					)
					await assert.rejects(
						f.client.query("UPDATE retired_accounting_records SET company_id=company_id"),
						{ code: "55000" }
					)
					await assert.rejects(f.client.query("DELETE FROM retired_accounting_records"), {
						code: "55000",
					})
					await assert.rejects(f.client.query("TRUNCATE retired_accounting_records"), {
						code: "55000",
					})
					const audit = (await f.client.query("SELECT new_values FROM audit_logs")).rows
					assert.equal(audit.length, 1)
					assert.deepEqual(Object.keys(audit[0].new_values).sort(), [
						"financialRowsChanged",
						"sourceState",
						"status",
						"taxOwnershipBackfilled",
					])
					assert.equal((await f.apply()).applied, false)
					assert.equal(
						(await f.client.query("SELECT count(*)::int AS count FROM audit_logs")).rows[0].count,
						1
					)
				}
			)
		} finally {
			for (const client of clients) await client.end().catch(() => {})
			await admin?.end()
			if (started) run("pg_ctl", ["-D", data, "-m", "immediate", "-w", "stop"])
			rmSync(directory, { recursive: true, force: true })
		}
	}
)
