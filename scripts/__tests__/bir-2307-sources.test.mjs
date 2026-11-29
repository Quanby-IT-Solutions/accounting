import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import { createRequire } from "node:module"
import { dirname, resolve } from "node:path"
import test from "node:test"
import { fileURLToPath, pathToFileURL } from "node:url"
import { runInNewContext } from "node:vm"

// A fresh in-memory PostgreSQL engine only: never reads application env/credentials or URLs.
test(
	"2307 uses actual posted company sources and Manila quarter boundaries without deriving EWT from VAT/FWT",
	{
		skip: !process.env.WORKSPACE_TEST_PGLITE_MODULE,
	},
	async t => {
		const { PGlite } = await import(pathToFileURL(process.env.WORKSPACE_TEST_PGLITE_MODULE).href)
		const db = new PGlite()
		t.after(() => db.close())
		await db.exec(`
	 CREATE TABLE gl_journal_entries(id int PRIMARY KEY,company_id text,status text,reversed_entry_id int,source_module text,source_document_type text,source_document_id text,branch_id int,currency_code text DEFAULT 'PHP',entry_date timestamp,reference_no text DEFAULT 'Journal',customer_id int,supplier_id int);
	 CREATE TABLE gl_journal_entry_lines(id serial PRIMARY KEY,entry_id int,account_id int,line_no int,debit_amount numeric,credit_amount numeric,remarks text);
	 CREATE TABLE customers(id int PRIMARY KEY,company_id text,name text,tin text,address text);
	 CREATE TABLE suppliers(id int PRIMARY KEY,company_id text,name text,tin text,address text);
	 CREATE TABLE sales_invoice(id int PRIMARY KEY,company_id text,canonical_journal_entry_id int,invoice_no text,receipt_no text,transaction_date timestamp,customer_id int,source_customer_name text,source_customer_tin text,source_customer_address text,net_amount numeric,withholding_tax numeric,status text,posted_at timestamp,branch_id int,record_origin text DEFAULT 'system_issued',historical_facts_confirmed bool DEFAULT false,historical_receivable_confirmed bool DEFAULT false,evidence_type text,vat_amount numeric DEFAULT 120,total_amount numeric DEFAULT 1120);
	 CREATE TABLE sales_invoice_line(id serial PRIMARY KEY,sales_invoice_id int,net_amount numeric,output_vat_amount numeric,vat_inclusive bool);
	 CREATE TABLE purchase_invoice(id int PRIMARY KEY,company_id text,journal_entry_id int,invoice_no text,invoice_date timestamp,supplier_id int,gross_amount numeric,tax_amount numeric,posting_status text,approval_status text,reversal_journal_entry_id int,branch_id int,historical_record bool DEFAULT false,historical_facts_confirmed bool DEFAULT false,historical_payable_confirmed bool DEFAULT false,attachment_key text,total_amount numeric DEFAULT 1999,atc text);
	 CREATE TABLE looseleaf_source_documents(id serial PRIMARY KEY,company_id text,branch_id int,journal_kind text,document_type text,source_module text,source_record_id text,posting_status text,canonical_journal_entry_id int,reversal_of_id int,gross_amount numeric,document_date timestamp,party_tin text,party_name text,party_address text DEFAULT 'City A',reference_no text,description text,tax_treatment text DEFAULT 'vatable');
	 CREATE TABLE finance_chart_accounts(id int PRIMARY KEY,account_code text,title text,is_active bool DEFAULT true);
	 CREATE TABLE chart_of_accounts(company_id text,account_code text,account_name text,account_type text,is_active bool DEFAULT true,is_posting_account bool DEFAULT true);
	 CREATE TABLE sales_payments(id int,sales_invoice_id int,canonical_journal_entry_id int,status text);
	 CREATE TABLE ap_vouchers(id int,supplier_invoice_id int,payment_journal_entry_id int,status text);
	 CREATE TABLE final_withholding_events(journal_line_id int);
	 INSERT INTO customers VALUES(1,'company-a','Customer A','987654321','City A'),(2,'company-b','Foreign Customer','111222333','Other City');
	 INSERT INTO suppliers VALUES(1,'company-a','Supplier A','987654321','City A'),(2,'company-b','Foreign Supplier','111222333','Other City');
	`)
		const timestamps = [
			"2026-06-30 15:59:59.999",
			"2026-06-30 16:00:00",
			"2026-09-30 15:59:59.999",
			"2026-09-30 16:00:00",
		]
		for (let id = 1; id <= 24; id++) {
			const company = id === 5 ? "company-b" : "company-a"
			await db.query(
				`INSERT INTO gl_journal_entries(id,company_id,status,reversed_entry_id,source_module,source_document_type,source_document_id) VALUES($1,$2,$3,NULL,$4,'sales_invoice',$5)`,
				[
					id,
					id === 6 ? "company-b" : company,
					id === 7 ? "Draft" : "Posted",
					id === 11 ? "final-withholding" : "sales-invoice",
					String(id),
				]
			)
			await db.query(
				`INSERT INTO sales_invoice(id,company_id,canonical_journal_entry_id,invoice_no,receipt_no,transaction_date,customer_id,source_customer_name,source_customer_tin,source_customer_address,net_amount,withholding_tax,status,posted_at) VALUES($1,$2,$1,$3,$3,$4,$5,$6,$7,$8,1120,$9,$10,'2026-07-01')`,
				[
					id,
					company,
					`INV-${String(id).padStart(4, "0")}`,
					timestamps[id - 1] ?? "2026-07-01 01:00:00",
					id === 12 ? 2 : id === 13 ? null : 1,
					id === 13 ? "Historical Customer" : null,
					id === 13 ? "555666777" : null,
					id === 13 ? "Recorded City" : null,
					id === 10 ? 0 : 20,
					id === 9 ? "voided" : "posted",
				]
			)
			await db.query(
				`INSERT INTO sales_invoice_line(sales_invoice_id,net_amount,output_vat_amount,vat_inclusive) VALUES($1,1120,120,true)`,
				[id]
			)
			await db.query(
				`INSERT INTO gl_journal_entry_lines(entry_id,account_id,line_no,debit_amount,credit_amount) VALUES($1,1,1,1120,0),($1,2,2,0,1000),($1,3,3,0,120)`,
				[id]
			)
		}
		await db.exec(
			"INSERT INTO gl_journal_entries(id,company_id,status,reversed_entry_id,source_module,source_document_type,source_document_id) VALUES(100,'company-a','Posted',8,'sales-invoice-reversal','sales_invoice_reversal','8')"
		)
		for (let id = 1; id <= 19; id++) {
			const company = id === 5 ? "company-b" : "company-a",
				entry = 200 + id
			await db.query(
				`INSERT INTO gl_journal_entries(id,company_id,status,reversed_entry_id,source_module,source_document_type,source_document_id) VALUES($1,$2,'Posted',NULL,'accounts-payable','ap_supplier_invoice',$3)`,
				[entry, company, String(id)]
			)
			await db.query(
				`INSERT INTO purchase_invoice(id,company_id,journal_entry_id,invoice_no,invoice_date,supplier_id,gross_amount,tax_amount,posting_status,approval_status,reversal_journal_entry_id) VALUES($1,$2,$3,$4,$5,$6,1000,999,$7,$8,NULL)`,
				[
					id,
					company,
					entry,
					`PUR-${id}`,
					timestamps[id - 1] ?? "2026-07-01",
					id === 6 ? 2 : 1,
					id === 7 ? "unposted" : "posted",
					id === 8 ? "pending" : "approved",
				]
			)
			await db.query(
				`INSERT INTO gl_journal_entry_lines(entry_id,account_id,line_no,debit_amount,credit_amount) VALUES($1,4,1,1000,0),($1,5,2,999,0),($1,6,3,0,1999)`,
				[entry]
			)
		}
		await db.exec(`
	 INSERT INTO gl_journal_entries(id,company_id,status,reversed_entry_id,source_module,source_document_type,source_document_id) VALUES(300,'company-a','Posted',209,'accounts-payable','ap_supplier_invoice_reversal','9');
	 INSERT INTO looseleaf_source_documents(company_id,journal_kind,document_type,source_module,source_record_id,posting_status,canonical_journal_entry_id,gross_amount,document_date,party_tin,party_name,reference_no,description)
	 SELECT company_id,'sales_book','sale','sales-invoice',id::text,'posted',canonical_journal_entry_id,net_amount,transaction_date,COALESCE(source_customer_tin,'987654321'),COALESCE(source_customer_name,'Customer A'),invoice_no,'Recorded sale' FROM sales_invoice WHERE id<>14;
	 INSERT INTO looseleaf_source_documents(company_id,journal_kind,document_type,source_module,source_record_id,posting_status,canonical_journal_entry_id,gross_amount,document_date,party_tin,party_name,reference_no,description)
	 SELECT company_id,'purchases_book','purchase','accounts-payable',id::text,'posted',journal_entry_id,total_amount,invoice_date,'987654321','Supplier A',invoice_no,'Recorded purchase' FROM purchase_invoice WHERE id<>10;
	 UPDATE looseleaf_source_documents SET posting_status='unposted' WHERE canonical_journal_entry_id IN(15,211);
	 UPDATE looseleaf_source_documents SET reversal_of_id=999 WHERE canonical_journal_entry_id IN(16,212);
	 UPDATE looseleaf_source_documents SET gross_amount=gross_amount+1 WHERE canonical_journal_entry_id IN(17,213);
	 UPDATE gl_journal_entry_lines SET debit_amount=debit_amount+1 WHERE entry_id IN(18,214) AND line_no=1;
	 UPDATE gl_journal_entries SET currency_code='USD' WHERE id IN(19,215);
	 UPDATE looseleaf_source_documents SET branch_id=9 WHERE canonical_journal_entry_id IN(20,216);
	 UPDATE sales_invoice SET record_origin='historical' WHERE id IN(21,23);
	 UPDATE sales_invoice SET historical_facts_confirmed=true,historical_receivable_confirmed=true,evidence_type='original_invoice' WHERE id=23;
	 UPDATE sales_invoice_line SET output_vat_amount=1130 WHERE sales_invoice_id=22;
	 UPDATE purchase_invoice SET historical_record=true WHERE id IN(17,18);
	 UPDATE purchase_invoice SET historical_facts_confirmed=true,historical_payable_confirmed=true,attachment_key='original.pdf' WHERE id=18;
	 UPDATE gl_journal_entries SET customer_id=2 WHERE id=24;
	 UPDATE gl_journal_entries SET supplier_id=2 WHERE id=219;
	`)
		const backendRequire = createRequire(
			new URL("../../apps/backend/package.json", import.meta.url)
		)
		const ts = backendRequire("typescript"),
			{ PgDialect } = backendRequire("drizzle-orm/pg-core")
		const contracts = await import("../../packages/contracts/dist/bir-2307.js")
		const module = { exports: {} }
		const servicePath = new URL(
			"../../apps/backend/src/modules/v1/bir-compliance/creditable-withholding.service.ts",
			import.meta.url
		)
		const code = ts.transpileModule(readFileSync(servicePath, "utf8"), {
			compilerOptions: {
				module: ts.ModuleKind.CommonJS,
				target: ts.ScriptTarget.ES2022,
				experimentalDecorators: true,
			},
		}).outputText
		const execute = async query => {
			const { sql, params } = new PgDialect().sqlToQuery(query)
			return db.query(sql, params)
		}
		const loaded = new Map()
		const requireFrom = from => name => {
			if (name === "@repo/contracts/bir-2307") return contracts
			if (name === "@repo/db/client") return { createDBClient: () => ({ execute }) }
			if (name === "@repo/db/schema") return {}
			if (name === "@/common/dates/philippine-business-date") return {}
			if (name === "@/common/security/page-access")
				return { assertActionPageAccess: async () => {} }
			if (name === "@/common/security/actor-policy")
				return {
					requireCompanyActor: async () => ({
						id: "actor",
						companyId: "company-a",
						name: "Accountant",
						role: "accountant",
						branchId: null,
					}),
					canWriteCompanyAccounting: () => true,
				}
			if (name.startsWith(".")) {
				const filename = resolve(dirname(from), `${name}.ts`)
				if (loaded.has(filename)) return loaded.get(filename)
				const local = { exports: {} }
				loaded.set(filename, local.exports)
				const output = ts.transpileModule(readFileSync(filename, "utf8"), {
					compilerOptions: {
						module: ts.ModuleKind.CommonJS,
						target: ts.ScriptTarget.ES2022,
						experimentalDecorators: true,
					},
				}).outputText
				runInNewContext(
					output,
					{
						module: local,
						exports: local.exports,
						Buffer,
						Date,
						require: requireFrom(filename),
					},
					{ filename }
				)
				return local.exports
			}
			return backendRequire(name)
		}
		runInNewContext(
			code,
			{
				module,
				exports: module.exports,
				Buffer,
				Date,
				require: requireFrom(fileURLToPath(servicePath)),
			},
			{ filename: fileURLToPath(servicePath) }
		)
		const service = new module.exports.CreditableWithholdingService()
		const sales = await service.sources({ direction: "sales", year: 2026, quarter: 3 }, "actor")
		assert.deepEqual(JSON.parse(JSON.stringify(sales.sources.map(row => [row.id, row.date]))), [
			[2, "2026-07-01"],
			[10, "2026-07-01"],
			[13, "2026-07-01"],
			[14, "2026-07-01"],
			[15, "2026-07-01"],
			[16, "2026-07-01"],
			[17, "2026-07-01"],
			[20, "2026-07-01"],
			[23, "2026-07-01"],
			[3, "2026-09-30"],
		])
		assert.equal(sales.sources[0].reference, "INV-0002")
		assert.ok(
			sales.sources.every(row => Number(row.incomeAmount) === 1000),
			"Recorded 1,120 including VAT must supply only the 1,000 pre-VAT base candidate"
		)
		const purchases = await service.sources(
			{ direction: "purchases", year: 2026, quarter: 3 },
			"actor"
		)
		assert.deepEqual(JSON.parse(JSON.stringify(purchases.sources.map(row => [row.id, row.date]))), [
			[2, "2026-07-01"],
			[10, "2026-07-01"],
			[11, "2026-07-01"],
			[12, "2026-07-01"],
			[13, "2026-07-01"],
			[16, "2026-07-01"],
			[18, "2026-07-01"],
			[3, "2026-09-30"],
		])
		assert.ok(purchases.sources.every(row => row.withholdingAmount === null))
		assert.match(purchases.warnings[0], /invoice VAT.*not.*actual creditable withholding/i)
		await db.exec(
			`UPDATE customers SET name='Later directory name',tin='999888777',address='Later city' WHERE company_id='company-a'; UPDATE suppliers SET name='Later supplier name',tin='999888777',address='Later city' WHERE company_id='company-a'`
		)
		const historicalSales = await service.sources(
			{ direction: "sales", year: 2026, quarter: 3 },
			"actor"
		)
		const historicalPurchases = await service.sources(
			{ direction: "purchases", year: 2026, quarter: 3 },
			"actor"
		)
		for (const actual of [historicalSales.sources[0], historicalPurchases.sources[0]]) {
			assert.equal(
				actual.partyTin,
				"987654321",
				"The posted book taxpayer must survive later directory edits"
			)
			assert.equal(actual.partyAddress, "City A")
			assert.doesNotMatch(actual.partyName, /Later/)
		}

		// Separate actual tax-credit/payable entries from invoice totals. A candidate is
		// not treated as EWT until the accountant explicitly reviews its classification.
		await db.exec(`
		 INSERT INTO finance_chart_accounts(id,account_code,title) VALUES
		 (7,'CWT-ASSET','Creditable tax receivable'),(8,'CWT-PAYABLE','Creditable withholding payable'),
		 (9,'INACTIVE','Inactive tax account'),(10,'NONPOSTING','Parent account'),(11,'FOREIGN-ONLY','Other workspace account');
		 INSERT INTO chart_of_accounts(company_id,account_code,account_name,account_type) VALUES
		 ('company-a','CWT-ASSET','Creditable tax receivable','asset'),('company-a','CWT-PAYABLE','Creditable withholding payable','liability'),
		 ('company-a','INACTIVE','Inactive tax account','asset'),('company-a','NONPOSTING','Parent account','asset'),('company-b','FOREIGN-ONLY','Other workspace account','asset');
		 UPDATE finance_chart_accounts SET is_active=false WHERE id=9;
		 UPDATE chart_of_accounts SET is_posting_account=false WHERE account_code='NONPOSTING';
		`)
		for (let entry = 901; entry <= 914; entry++) {
			await db.query(
				`INSERT INTO gl_journal_entries(id,company_id,status,reversed_entry_id,source_module,source_document_type,source_document_id,entry_date,reference_no,customer_id,supplier_id,currency_code)
			VALUES($1::integer,$2,$3,$4,'manual','manual_journal',($1::integer)::text,'2026-07-02',$5,$6,$7,$8)`,
				[
					entry,
					entry === 903 ? "company-b" : "company-a",
					entry === 904 ? "Draft" : "Posted",
					entry === 905 ? 900 : entry === 909 ? 908 : null,
					`BOOK-${entry}`,
					entry === 902 ? null : 1,
					entry === 902 ? 1 : null,
					entry === 907 ? "USD" : "PHP",
				]
			)
			const account =
				entry === 911 ? 9 : entry === 912 ? 10 : entry === 913 ? 11 : entry === 902 ? 8 : 7
			await db.query(
				`INSERT INTO gl_journal_entry_lines(id,entry_id,account_id,line_no,debit_amount,credit_amount) VALUES($1,$2,$3,1,$4,$5),($6,$2,99,2,$5,$4)`,
				[
					entry * 10 + 1,
					entry,
					account,
					entry === 902 ? "0" : "50.01",
					entry === 902 ? "20.03" : "0",
					entry * 10 + 2,
				]
			)
		}
		await db.exec(
			`INSERT INTO final_withholding_events VALUES(9061); UPDATE gl_journal_entry_lines SET debit_amount=debit_amount+1 WHERE id=9101; UPDATE gl_journal_entries SET source_module='final-withholding' WHERE id=914`
		)
		const salesBooks = await service.bookLines(
			{ direction: "sales", year: 2026, quarter: 3 },
			"actor"
		)
		assert.deepEqual(
			Array.from(salesBooks.lines, line => line.id),
			[9011]
		)
		assert.equal(salesBooks.lines[0].debitAmount, "50.01")
		assert.equal(salesBooks.lines[0].date, "2026-07-02")
		const purchaseBooks = await service.bookLines(
			{ direction: "purchases", year: 2026, quarter: 3 },
			"actor"
		)
		assert.deepEqual(
			Array.from(purchaseBooks.lines, line => line.id),
			[9021]
		)
		assert.equal(purchaseBooks.lines[0].creditAmount, "20.03")
		await db.exec(`UPDATE gl_journal_entries SET status='Draft' WHERE id=901`)
		const refreshedBooks = await service.bookLines(
			{ direction: "sales", year: 2026, quarter: 3 },
			"actor"
		)
		assert.ok(
			refreshedBooks.lines.every(line => line.id !== 9011),
			"A source that becomes unposted must disappear on reload"
		)

		// Execute the real JSONB claim query against PostgreSQL semantics, including
		// old certificate metadata and separate sales/purchases invoice ID spaces.
		await db.exec(
			`CREATE TABLE bir_form_records(id int PRIMARY KEY,company_id text,form_type text,status text,form_data jsonb)`
		)
		const allocation = {
			sourceId: 2,
			journalLineId: 9011,
			section: "income",
			atc: "WI010",
			incomePayment: "Reviewed services",
			taxBase: "600.00",
			recognitionDate: "2026-07-02",
			confirmed: true,
		}
		const insertClaim = (id, company, status, direction, allocations, formType = "2307") =>
			db.query(`INSERT INTO bir_form_records VALUES($1,$2,$3,$4,$5::jsonb)`, [
				id,
				company,
				formType,
				status,
				JSON.stringify({ direction, bookAllocations: allocations }),
			])
		await insertClaim(1, "company-a", "draft", "sales", undefined)
		await insertClaim(2, "company-a", "draft", "sales", { legacy: true })
		await insertClaim(3, "company-b", "draft", "sales", [allocation])
		await insertClaim(4, "company-a", "voided", "sales", [allocation])
		await insertClaim(5, "company-a", "draft", "sales", [allocation], "2551Q")
		await insertClaim(6, "company-a", "draft", "purchases", [
			{ ...allocation, journalLineId: 9021, taxBase: "1000.00" },
		])
		await insertClaim(7, "company-a", "draft", "sales", [allocation])
		const claimInput = {
			direction: "sales",
			year: 2026,
			quarter: 3,
			id: 7,
			bookAllocations: [allocation],
		}
		const claimSources = [sales.sources.find(source => source.id === 2)]
		await service.assertBookClaims({ execute }, "company-a", claimInput, claimSources)
		await assert.rejects(
			service.assertBookClaims({ execute }, "company-a", { ...claimInput, id: 8 }, claimSources),
			/already allocated to another active Form 2307/
		)
		await db.query(`UPDATE bir_form_records SET form_data=$1::jsonb WHERE id=7`, [
			JSON.stringify({
				direction: "sales",
				bookAllocations: [{ ...allocation, journalLineId: 9991, taxBase: "400.00" }],
			}),
		])
		await service.assertBookClaims({ execute }, "company-a", { ...claimInput, id: 8 }, claimSources)
		await assert.rejects(
			service.assertBookClaims(
				{ execute },
				"company-a",
				{ ...claimInput, id: 8, bookAllocations: [{ ...allocation, taxBase: "600.01" }] },
				claimSources
			),
			/already allocated to active certificates/
		)
		await db.exec(`UPDATE bir_form_records SET status='voided' WHERE id=7`)
		await service.assertBookClaims({ execute }, "company-a", { ...claimInput, id: 8 }, claimSources)
		await db.query(`UPDATE bir_form_records SET form_data=$1::jsonb WHERE id=6`, [
			JSON.stringify({ direction: "purchases", bookAllocations: [allocation] }),
		])
		await assert.rejects(
			service.assertBookClaims({ execute }, "company-a", { ...claimInput, id: 8 }, claimSources),
			/already allocated to another active Form 2307/
		)
		await db.exec(`UPDATE bir_form_records SET status='voided' WHERE id=6`)
		await insertClaim(8, "company-a", "draft", "sales", [
			{ ...allocation, journalLineId: 9992, section: "business", taxBase: "1000.00" },
		])
		await service.assertBookClaims({ execute }, "company-a", { ...claimInput, id: 9 }, claimSources)
		await assert.rejects(
			service.assertBookClaims(
				{ execute },
				"company-a",
				{ ...claimInput, id: 9, bookAllocations: [{ ...allocation, section: "business" }] },
				claimSources
			),
			/already allocated to active certificates/
		)
		await db.exec("BEGIN")
		try {
			await service.lockBookResources({ execute }, "company-a", "sales", [allocation])
		} finally {
			await db.exec("ROLLBACK")
		}
	}
)
