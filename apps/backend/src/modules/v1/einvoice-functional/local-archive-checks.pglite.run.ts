/**
 * RON-365: the archive checks against real SQL on an in-memory PGlite
 * database. Run by local-archive-checks.spec.ts in a child process (tsx). It
 * never connects to a configured database.
 */
import assert from "node:assert/strict"
import { createRequire } from "node:module"
import { PGlite } from "@electric-sql/pglite"
import { drizzle } from "drizzle-orm/pglite"

import type * as Eis from "@/modules/bir-eis/eis-reconciliation"

import type * as Checks from "./local-archive-checks.service"

const archive = (id: number, number: string, net: number) =>
	JSON.stringify({
		sourceIdentity: { companyId: "company-a", invoiceId: id, branchId: 3 },
		receipt: {
			companyId: "company-a",
			documentNo: number,
			netAmount: net,
			outputVat: 12,
			isDraft: false,
		},
	})

const LOCAL = `
	CREATE TABLE sales_invoice (id integer, company_id text, branch_id integer, invoice_no text, status text,
		record_origin text, net_amount numeric, output_vat_amount numeric, posted_at timestamp,
		canonical_journal_entry_id integer, manual_serial text);
	INSERT INTO sales_invoice VALUES
		(1, 'company-a', 3, 'A-001', 'posted', 'system_issued', 112, 12, null, null, null),
		(2, 'company-a', 4, 'A-002', 'paid', 'system_issued', 112, 12, null, null, null),
		(3, 'company-b', 3, 'FOREIGN', 'posted', 'system_issued', 112, 12, null, null, null),
		(4, 'company-a', 3, 'DRAFT', 'draft', 'system_issued', 112, 12, null, null, null),
		(5, 'company-a', 3, 'CANCELLED-DRAFT', 'cancelled', 'system_issued', 112, 12, null, null, null),
		(6, 'company-a', 3, 'MANUAL', 'posted', 'system_issued', 112, 12, null, null, 'M-1'),
		(7, 'company-a', 3, 'HISTORICAL', 'posted', 'historical', 112, 12, null, null, null),
		(8, 'company-a', 3, 'A-008', 'posted', 'system_issued', 112.01, 12, null, null, null),
		(9, 'company-a', 3, 'A-009', 'voided', 'system_issued', 112, 12, now(), null, null);
	CREATE TABLE transaction_documents (id text, company_id text, invoice_id integer, document_number text,
		status text, kind text, event text, created_at timestamptz, snapshot jsonb);
	INSERT INTO transaction_documents VALUES
		('d1', 'company-a', 1, 'A-001', 'ready', 'invoice', 'invoice_posted', now(), '${archive(1, "A-001", 112)}'),
		('d8', 'company-a', 8, 'A-008', 'pending', 'invoice', 'invoice_posted', now(), '${archive(8, "A-008", 112)}');
`

const RETAINED = `
	CREATE TABLE eis_submissions (id text, company_id text, invoice_id integer, document_no text, status text,
		environment text, event_type text, submit_id text, accepted_at timestamptz, attempt_count integer,
		snapshot jsonb, payload_hash text, created_at timestamptz);
	INSERT INTO eis_submissions VALUES
		('r1', 'company-a', 1, 'A-001', 'rejected', 'certification', 'invoice_posted', null, null, 1, '{}', 'old', now()),
		('orphan', 'company-a', 90, 'GONE', 'needs_review', 'certification', 'invoice_posted', null, null, 1, '{}', 'old', now());
	CREATE TABLE eis_submission_attempts (id text, company_id text, submission_id text, status text,
		attempt_no integer, completed_at timestamptz, document_results jsonb);
`

async function main() {
	const require = createRequire(__filename)
	const filename = require.resolve("@repo/db/client")
	require.cache[filename] = {
		id: filename,
		filename,
		loaded: true,
		exports: {
			createDBClient: () => {
				throw new Error("This check never connects to a configured database")
			},
		},
	} as NodeModule
	const { loadLocalArchiveChecks } = require("./local-archive-checks.service.ts") as typeof Checks
	const { loadInvoiceReconciliation } =
		require("@/modules/bir-eis/eis-reconciliation") as typeof Eis

	const client = new PGlite()
	try {
		await client.exec(LOCAL)
		const db = drizzle({ client }) as never
		const branch = { companyId: "company-a", branchId: 3 }
		const company = { companyId: "company-a", branchId: null }

		// No EIS table exists yet: the checks cannot be reading one.
		const own = await loadLocalArchiveChecks(db, branch, {})
		assert.deepEqual(own.rows, [
			{ invoiceId: 1, invoiceNo: "A-001", invoiceStatus: "posted", issues: [] },
			{
				invoiceId: 8,
				invoiceNo: "A-008",
				invoiceStatus: "posted",
				issues: ["LOCAL_ARCHIVE_AMOUNT_MISMATCH", "LOCAL_ARCHIVE_INCOMPLETE"],
			},
			{
				invoiceId: 9,
				invoiceNo: "A-009",
				invoiceStatus: "voided",
				issues: ["LOCAL_ARCHIVE_MISSING"],
			},
		])
		assert.equal(own.hasMore, false)
		assert.equal(own.nextAfterInvoiceId, null)

		const first = await loadLocalArchiveChecks(db, company, { limit: 2 })
		assert.deepEqual(
			first.rows.map(row => row.invoiceId),
			[1, 2]
		)
		assert.equal(first.nextAfterInvoiceId, 2)
		const second = await loadLocalArchiveChecks(db, company, { limit: 2, afterInvoiceId: 2 })
		assert.deepEqual(
			second.rows.map(row => row.invoiceId),
			[8, 9]
		)
		assert.equal(second.hasMore, false)

		// Retained records change the web's answer and never this one.
		await client.exec(RETAINED)
		const after = await loadLocalArchiveChecks(db, branch, {})
		assert.deepEqual(after.rows, own.rows)
		const web = await loadInvoiceReconciliation(db, company, { limit: 50 })
		assert.deepEqual(
			web.rows.map(row => row.invoiceId),
			[1, 2, 8, 9, 90]
		)
		assert.ok(web.rows[0]!.issues.includes("RETAINED_REJECTED"))
		const all = await loadLocalArchiveChecks(db, company, { limit: 50 })
		assert.deepEqual(
			all.rows.map(row => row.issues),
			web.rows
				.slice(0, 4)
				.map(row => row.issues.filter(issue => issue.startsWith("LOCAL_ARCHIVE_")))
		)
	} finally {
		await client.close()
	}
	console.log("RON-365 pglite ok")
}

main().catch(error => {
	console.error(error)
	process.exit(1)
})
