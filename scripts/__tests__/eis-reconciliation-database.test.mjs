import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import { createRequire } from "node:module"
import test from "node:test"
import vm from "node:vm"
import { PGlite } from "@electric-sql/pglite"
import ts from "typescript"

const backend = new URL("../../apps/backend/", import.meta.url)
const requireBackend = createRequire(new URL("package.json", backend))
const { PgDialect } = requireBackend("drizzle-orm/pg-core")
const module = { exports: {} }
vm.runInNewContext(
	ts.transpileModule(
		readFileSync(new URL("src/modules/bir-eis/eis-reconciliation.ts", backend), "utf8"),
		{
			compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
		}
	).outputText,
	{
		module,
		exports: module.exports,
		Buffer,
		require(name) {
			if (name === "./eis-repository") return { eisPayloadHash: () => "synthetic-source-hash" }
			if (name === "./eis-types")
				return { EIS_STATUSES: ["queued", "accepted", "rejected", "needs_review"] }
			return requireBackend(name)
		},
	}
)

test("real local SQL scopes branch/tenant, omits unissued cancellations, pages completely and retains owned orphan review", async () => {
	const postgres = await PGlite.create()
	try {
		await postgres.exec(`
			CREATE TABLE sales_invoice (id integer,company_id text,branch_id integer,invoice_no text,status text,
				record_origin text,net_amount numeric,output_vat_amount numeric,posted_at timestamp,canonical_journal_entry_id integer);
			INSERT INTO sales_invoice VALUES
				(1,'company-a',3,'A-001','posted','system_issued',112,12,null,null),
				(2,'company-a',4,'A-002','paid','system_issued',112,12,null,null),
				(3,'company-b',3,'FOREIGN','posted','system_issued',112,12,null,null),
				(4,'company-a',3,'DRAFT','draft','system_issued',112,12,null,null),
				(5,'company-a',3,'CANCELLED-DRAFT','cancelled','system_issued',112,12,null,null),
				(7,'company-a',3,'HISTORICAL','posted','historical',112,12,null,null),
				(8,'company-a',3,'A-008','posted','system_issued',112,12,null,null);
			CREATE TABLE transaction_documents (id text,company_id text,invoice_id integer,document_number text,status text,
				kind text,event text,created_at timestamptz,snapshot jsonb);
			INSERT INTO transaction_documents VALUES ('archive-1','company-a',1,'A-001','ready','invoice','invoice_posted',now(),
				'{"sourceIdentity":{"companyId":"company-a","invoiceId":1,"branchId":3},"receipt":{"companyId":"company-a","documentNo":"A-001","netAmount":112,"outputVat":12,"isDraft":false}}');
			CREATE TABLE eis_submissions (id text,company_id text,invoice_id integer,document_no text,status text,environment text,
				event_type text,submit_id text,accepted_at timestamptz,attempt_count integer,snapshot jsonb,payload_hash text,created_at timestamptz);
			INSERT INTO eis_submissions VALUES
				('legacy-1','company-a',1,'A-001','rejected','certification','invoice_posted',null,null,1,'{}','old',now()),
				('orphan-a','company-a',90,'RETAINED-A','needs_review','certification','invoice_posted',null,null,1,'{}','old',now()),
				('orphan-b','company-b',91,'FOREIGN-ORPHAN','needs_review','certification','invoice_posted',null,null,1,'{}','old',now());
			CREATE TABLE eis_submission_attempts (id text,company_id text,submission_id text,status text,attempt_no integer,
				completed_at timestamptz,document_results jsonb);
		`)
		const queries = []
		const database = {
			execute: statement => {
				const query = new PgDialect().sqlToQuery(statement)
				queries.push(query)
				return postgres.query(query.sql, query.params)
			},
		}
		const load = module.exports.loadInvoiceReconciliation
		const first = await load(database, { companyId: "company-a", branchId: 3 }, { limit: 1 })
		assert.deepEqual(
			Array.from(first.rows, row => row.invoiceId),
			[1]
		)
		assert.ok(first.rows[0].issues.includes("RETAINED_REJECTED"))
		assert.equal(first.hasMore, true)
		const second = await load(
			database,
			{ companyId: "company-a", branchId: 3 },
			{ limit: 1, afterInvoiceId: first.nextAfterInvoiceId }
		)
		assert.deepEqual(
			Array.from(second.rows, row => row.invoiceId),
			[8]
		)
		assert.equal(second.hasMore, false)
		assert.ok(second.rows[0].issues.includes("LOCAL_ARCHIVE_MISSING"))
		assert.ok(!second.rows[0].issues.some(issue => issue.includes("TRANSMISSION")))
		const all = await load(database, { companyId: "company-a", branchId: null }, { limit: 50 })
		assert.deepEqual(
			Array.from(all.rows, row => row.invoiceId),
			[1, 2, 8, 90]
		)
		assert.ok(all.rows.at(-1).issues.includes("LOCAL_INVOICE_MISSING"))
		assert.ok(queries.every(query => !/\b(?:INSERT|UPDATE|DELETE)\b/.test(query.sql)))
	} finally {
		await postgres.close()
	}
})
