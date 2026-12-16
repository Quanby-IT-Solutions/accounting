import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import { createRequire } from "node:module"
import test from "node:test"
import vm from "node:vm"
import { PGlite } from "@electric-sql/pglite"
import ts from "typescript"

const backend = new URL("../../apps/backend/", import.meta.url)
const fromBackend = createRequire(new URL("package.json", backend))
const { PgDialect } = fromBackend("drizzle-orm/pg-core")
const migrations = new URL("../../packages/db/src/migrations/", import.meta.url)
const FIRST = "20261128150000_bir_eis_submissions.sql"
const EVIDENCE = [
	"20261209120000_eis_document_identity.sql",
	"20261209130000_invoice_audit_dispatch.sql",
]

async function database(files) {
	const db = await PGlite.create()
	await db.exec(`
		CREATE TABLE companies (id text PRIMARY KEY);
		INSERT INTO companies VALUES ('tenant-a');
		CREATE TABLE sales_invoice (id integer PRIMARY KEY, branch_id integer, terminal_id integer,
			company_id text, record_origin text);
		CREATE TABLE transaction_documents (id serial PRIMARY KEY, document_number text, company_id text,
			invoice_id integer, payment_id integer, kind text, event text, created_at timestamp DEFAULT now());
		CREATE TABLE invoice_delivery_events (id integer, company_id text, sales_invoice_id integer);
		CREATE TABLE sales_payments (id integer, sales_invoice_id integer);
		CREATE TABLE sales_returns (id integer, sales_invoice_id integer);
		CREATE TABLE refund_transactions (id integer, sales_invoice_id integer);
		CREATE TABLE adjustment_documents (id integer, company_id text, branch_id integer,
			original_sales_invoice_id integer);
		CREATE TABLE audit_logs (id serial PRIMARY KEY, action text, module text, entity_name text,
			entity_id text, user_id text, created_at timestamp DEFAULT now(), old_values jsonb,
			new_values jsonb, company_id text, branch_id integer);
	`)
	for (const file of files) await db.exec(readFileSync(new URL(file, migrations), "utf8"))
	await db.exec(`
		INSERT INTO sales_invoice VALUES (42, 7, NULL, 'tenant-a', 'system_issued');
		INSERT INTO transaction_documents (document_number, company_id, invoice_id, kind, event)
			VALUES ('INV-42', 'tenant-a', 42, 'invoice', 'invoice_posted');
		INSERT INTO audit_logs (action, module, entity_name, entity_id, company_id, branch_id, new_values)
			VALUES ('post', 'sales-invoice', 'sales_invoice', '42', 'tenant-a', 7, '{"status":"posted"}');
	`)
	return db
}

async function exportAudit(db) {
	const { outputText } = ts.transpileModule(
		readFileSync(
			new URL(
				"src/modules/v1/sales-invoice-official-receipt/invoice-audit-export.service.ts",
				backend
			),
			"utf8"
		),
		{
			compilerOptions: {
				module: ts.ModuleKind.CommonJS,
				target: ts.ScriptTarget.ES2022,
				experimentalDecorators: true,
			},
		}
	)
	const dialect = new PgDialect()
	const mocks = {
		"@repo/db/client": {
			createDBClient: () => ({
				transaction: run =>
					db.transaction(client =>
						run({
							execute(query) {
								const { sql, params } = dialect.sqlToQuery(query)
								return client.query(sql, params)
							},
						})
					),
			}),
		},
		"@/common/audit/record-workspace-audit": { recordWorkspaceAudit: async () => 1 },
		"@/common/security/company-branch-scope": {
			requireCompanyBranchScope: async () => ({
				actor: { id: "admin", isAdmin: true },
				companyId: "tenant-a",
				branchId: 7,
			}),
		},
		"@/modules/bir-eis/eis-repository": { sanitizedEisDocumentResults: values => values },
		"@/modules/bir-eis/eis-result-messages": { eisValidationMessage: () => null },
	}
	const module = { exports: {} }
	vm.runInNewContext(outputText, {
		exports: module.exports,
		Buffer,
		require: name => (Object.hasOwn(mocks, name) ? mocks[name] : fromBackend(name)),
	})
	const { bytes } = await new module.exports.InvoiceAuditExportService().export("admin", 42)
	return JSON.parse(bytes.toString("utf8"))
}

const submission = `
	INSERT INTO eis_submissions (id, company_id, invoice_id, document_no, snapshot, payload_hash, environment)
		VALUES ('fe521448-6ad3-4ebd-82b1-14653c237c26', 'tenant-a', 42, 'INV-42',
			'{"profile":"cas-v2.2"}', repeat('a', 64), 'certification');
	INSERT INTO eis_submission_attempts (id, submission_id, company_id, action, attempt_no, status, started_at)
		VALUES ('0e521448-6ad3-4ebd-82b1-14653c237c26', 'fe521448-6ad3-4ebd-82b1-14653c237c26',
			'tenant-a', 'submit', 1, 'started', now());
`

for (const [label, files] of [
	["without the EIS evidence updates", [FIRST]],
	["with the EIS evidence updates", [FIRST, ...EVIDENCE]],
]) {
	test(`the audit history downloads on a database ${label}`, async () => {
		const db = await database(files)
		try {
			const empty = await exportAudit(db)
			assert.equal(empty.invoice.number, "INV-42")
			assert.deepEqual(
				empty.events.map(event => event.action),
				["post"]
			)
			assert.deepEqual(empty.transmissions, [])

			await db.exec(submission)
			const [sent] = (await exportAudit(db)).transmissions
			assert.equal(sent.attempts.length, 1)
			assert.equal(sent.attempts[0].preparedAt, null)
			assert.equal(sent.attempts[0].acknowledgmentId, null)
		} finally {
			await db.close()
		}
	})
}
