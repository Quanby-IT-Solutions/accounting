import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import { createRequire } from "node:module"
import { fileURLToPath, pathToFileURL } from "node:url"
import { runInNewContext } from "node:vm"
import test from "node:test"

// A fresh in-memory PostgreSQL engine only: never reads application env/credentials or URLs.
test("2307 uses actual posted company sources and Manila quarter boundaries without deriving EWT from VAT/FWT", {
	skip: !process.env.WORKSPACE_TEST_PGLITE_MODULE,
}, async t => {
	const { PGlite } = await import(pathToFileURL(process.env.WORKSPACE_TEST_PGLITE_MODULE).href)
	const db = new PGlite()
	t.after(() => db.close())
	await db.exec(`
	 CREATE TABLE gl_journal_entries(id int PRIMARY KEY,company_id text,status text,reversed_entry_id int,source_module text,source_document_type text,source_document_id text);
	 CREATE TABLE customers(id int PRIMARY KEY,company_id text,name text,tin text,address text);
	 CREATE TABLE suppliers(id int PRIMARY KEY,company_id text,name text,tin text,address text);
	 CREATE TABLE sales_invoice(id int PRIMARY KEY,company_id text,canonical_journal_entry_id int,invoice_no text,receipt_no text,transaction_date timestamp,customer_id int,source_customer_name text,source_customer_tin text,source_customer_address text,net_amount numeric,withholding_tax numeric,status text,posted_at timestamp);
	 CREATE TABLE purchase_invoice(id int PRIMARY KEY,company_id text,journal_entry_id int,invoice_no text,invoice_date timestamp,supplier_id int,gross_amount numeric,tax_amount numeric,posting_status text,approval_status text,reversal_journal_entry_id int);
	 INSERT INTO customers VALUES(1,'company-a','Customer A','987654321','City A'),(2,'company-b','Foreign Customer','111222333','Other City');
	 INSERT INTO suppliers VALUES(1,'company-a','Supplier A','987654321','City A'),(2,'company-b','Foreign Supplier','111222333','Other City');
	`)
	const timestamps = ["2026-06-30 15:59:59.999", "2026-06-30 16:00:00", "2026-09-30 15:59:59.999", "2026-09-30 16:00:00"]
	for (let id = 1; id <= 13; id++) {
		const company = id === 5 ? "company-b" : "company-a"
		await db.query(`INSERT INTO gl_journal_entries VALUES($1,$2,$3,NULL,$4,'sales_invoice',$5)`, [id, id === 6 ? "company-b" : company, id === 7 ? "Draft" : "Posted", id === 11 ? "final-withholding" : "sales-invoice", String(id)])
		await db.query(`INSERT INTO sales_invoice VALUES($1,$2,$1,$3,$3,$4,$5,$6,$7,$8,1120,$9,$10,'2026-07-01')`, [id, company, `INV-${String(id).padStart(4, "0")}`, timestamps[id - 1] ?? "2026-07-01 01:00:00", id === 12 ? 2 : id === 13 ? null : 1, id === 13 ? "Historical Customer" : null, id === 13 ? "555666777" : null, id === 13 ? "Recorded City" : null, id === 10 ? 0 : 20, id === 9 ? "voided" : "posted"])
	}
	await db.exec("INSERT INTO gl_journal_entries VALUES(100,'company-a','Posted',8,'sales-invoice-reversal','sales_invoice_reversal','8')")
	for (let id = 1; id <= 9; id++) {
		const company = id === 5 ? "company-b" : "company-a", entry = 200 + id
		await db.query(`INSERT INTO gl_journal_entries VALUES($1,$2,'Posted',NULL,'accounts-payable','ap_supplier_invoice',$3)`, [entry, company, String(id)])
		await db.query(`INSERT INTO purchase_invoice VALUES($1,$2,$3,$4,$5,$6,1000,999,$7,$8,NULL)`, [id, company, entry, `PUR-${id}`, timestamps[id - 1] ?? "2026-07-01", id === 6 ? 2 : 1, id === 7 ? "unposted" : "posted", id === 8 ? "pending" : "approved"])
	}
	await db.exec("INSERT INTO gl_journal_entries VALUES(300,'company-a','Posted',209,'accounts-payable','ap_supplier_invoice_reversal','9')")
	const backendRequire = createRequire(new URL("../../apps/backend/package.json", import.meta.url))
	const ts = backendRequire("typescript"), { PgDialect } = backendRequire("drizzle-orm/pg-core")
	const contracts = await import("../../packages/contracts/dist/bir-2307.js")
	const module = { exports: {} }
	const servicePath = new URL("../../apps/backend/src/modules/v1/bir-compliance/creditable-withholding.service.ts", import.meta.url)
	const code = ts.transpileModule(readFileSync(servicePath, "utf8"), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, experimentalDecorators: true } }).outputText
	const execute = async query => { const { sql, params } = new PgDialect().sqlToQuery(query); return db.query(sql, params) }
	runInNewContext(code, {
		module, exports: module.exports, Buffer, Date,
		require: name => {
			if (name === "@repo/contracts/bir-2307") return contracts
			if (name === "@repo/db/client") return { createDBClient: () => ({ execute }) }
			if (name === "@repo/db/schema") return {}
			if (name === "@/common/dates/philippine-business-date") return {}
			if (name === "@/common/security/page-access") return { assertActionPageAccess: async () => {} }
			if (name === "@/common/security/actor-policy") return { requireCompanyActor: async () => ({ id: "actor", companyId: "company-a", name: "Accountant", role: "accountant", branchId: null }), canWriteCompanyAccounting: () => true }
			return backendRequire(name)
		},
	}, { filename: fileURLToPath(servicePath) })
	const service = new module.exports.CreditableWithholdingService()
	const sales = await service.sources({ direction: "sales", year: 2026, quarter: 3 }, "actor")
	assert.deepEqual(JSON.parse(JSON.stringify(sales.sources.map(row => [row.id, row.date]))), [[2, "2026-07-01"], [13, "2026-07-01"], [3, "2026-09-30"]])
	assert.equal(sales.sources[0].reference, "INV-0002")
	const purchases = await service.sources({ direction: "purchases", year: 2026, quarter: 3 }, "actor")
	assert.deepEqual(JSON.parse(JSON.stringify(purchases.sources.map(row => [row.id, row.date]))), [[2, "2026-07-01"], [3, "2026-09-30"]])
	assert.ok(purchases.sources.every(row => row.withholdingAmount === null))
	assert.match(purchases.warnings[0], /purchase VAT and final withholding are not Form 2307/)
})
