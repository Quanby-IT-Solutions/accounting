import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import { createRequire } from "node:module"
import test from "node:test"
import vm from "node:vm"
import { PGlite } from "@electric-sql/pglite"
import ts from "typescript"

const backend = new URL("../../apps/backend/", import.meta.url)
const migrations = new URL("../../packages/db/src/migrations/", import.meta.url)
const fromBackend = createRequire(new URL("package.json", backend))
const { PgDialect } = fromBackend("drizzle-orm/pg-core")
const dialect = new PgDialect()
function loadMonitoringQuery(file) {
	const source = ts.transpileModule(
		readFileSync(new URL(`src/modules/v1/bir-monitoring/${file}.ts`, backend), "utf8"),
		{ compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }
	).outputText
	const exports = {}
	vm.runInNewContext(source, {
		exports,
		require: name =>
			name === "./bir-monitoring-issued-invoice"
				? loadMonitoringQuery("bir-monitoring-issued-invoice")
				: fromBackend(name),
	})
	return exports
}
const { birMonitoringReportQuery, birMonitoringCreditMemoQuery, BIR_MONITORING_KINDS } =
	loadMonitoringQuery("bir-monitoring.query")
const { birMonitoringIssuedInvoiceQuery } = loadMonitoringQuery("bir-monitoring-issued-invoice")

test("monitoring reads all approved categories using company and Philippine year boundaries", async () => {
	const postgres = await PGlite.create()
	try {
		await postgres.exec(`
			CREATE TABLE companies (id text PRIMARY KEY, workspace_status text);
			INSERT INTO companies VALUES ('tenant-a','active'), ('tenant-b','archived');
			CREATE TABLE sales_invoice (
				id integer, company_id text, transaction_date timestamp, invoice_no text, receipt_no text,
				status text, document_type text, net_amount numeric(16,2), record_origin text, source_customer_name text
			);
			INSERT INTO sales_invoice VALUES
				(1, 'tenant-a', '2026-01-01', 'INV-A', '', 'posted', 'sales_invoice', 99999999999999.97, 'system_issued', 'PRIVATE-BUYER'),
				(2, 'tenant-b', '2026-01-01', 'OTHER-TENANT', '', 'posted', 'sales_invoice', 12, 'system_issued', 'OTHER-PII'),
				(3, 'tenant-a', '2025-12-31', 'PRIOR-ISSUE-DAY', '', 'posted', 'sales_invoice', 12, 'system_issued', 'OTHER-PII'),
				(4, 'tenant-a', '2026-01-01', 'DRAFT', '', 'draft', 'sales_invoice', 12, 'system_issued', 'OTHER-PII');
			ALTER TABLE sales_invoice ADD COLUMN branch_id integer, ADD COLUMN terminal_id integer;
			ALTER TABLE sales_invoice ADD COLUMN gross_amount numeric(16,2), ADD COLUMN discount_amount numeric(16,2),
				ADD COLUMN vatable_amount numeric(16,2), ADD COLUMN vat_exempt_amount numeric(16,2),
				ADD COLUMN zero_rated_amount numeric(16,2), ADD COLUMN output_vat_amount numeric(16,2),
				ADD COLUMN withholding_tax numeric(16,2);
			UPDATE sales_invoice SET branch_id=7;
			UPDATE sales_invoice SET gross_amount=99999999999999.99, discount_amount=0.02, vatable_amount=0,
				vat_exempt_amount=99999999999999.97, zero_rated_amount=0, output_vat_amount=0, withholding_tax=15.88
			WHERE id=1;
			CREATE TABLE sales_returns (id integer, sales_invoice_id integer, returned_at timestamp);
			INSERT INTO sales_returns VALUES
				(41,1,'2026-03-01'), (42,2,'2026-03-01'), (43,1,'1970-01-01');

			CREATE TABLE sales_payments (
				id integer, sales_invoice_id integer, received_at timestamp, status text, payment_method text,
				amount numeric(16,2), reference_no text
			);
			INSERT INTO sales_payments VALUES
				(11, 1, '2025-12-31 16:00:00', 'posted', 'cash', 100, 'PRIVATE-TENDER'),
				(12, 2, '2025-12-31 16:00:00', 'posted', 'cash', 100, 'OTHER-TENDER'),
				(13, 1, '2025-12-31 15:59:59', 'refund', 'cash', 8, 'PRIOR-YEAR-TENDER');

			CREATE TABLE adjustment_documents (
				id integer, company_id text, issued_at timestamp, document_no text, original_document_no text,
				document_type text, adjustment_snapshot jsonb, branch_id integer, terminal_id integer,
				source_record_id text, source_module text, original_sales_invoice_id integer, original_snapshot jsonb
			);
			INSERT INTO adjustment_documents VALUES
				(21, 'tenant-a', '2026-03-01', 'CM-A', 'INV-A', 'sales_return',
					'{"adjustmentAmount":"20.99","reason":"PRIVATE-ADJUSTMENT"}', 7, 3, '41', 'sales-returns', 1, '{}'),
				(22, 'tenant-b', '2026-03-01', 'OTHER-TENANT', 'OTHER-TENANT', 'sales_return', '{}', 7, 3, '42', 'sales-returns', 2, '{}'),
				(23, 'tenant-a', '2026-02-28', 'CM-BRANCH', 'INV-A', 'sales_return', '{}', 8, 3, '41', 'sales-returns', 1, '{}'),
				(24, 'tenant-a', '2026-02-28', 'CM-UNPOSTED', 'INV-A', 'sales_return', '{}', 7, 3, '43', 'sales-returns', 1, '{}'),
				(25, 'tenant-a', '2026-02-28', 'RF-A', 'INV-A', 'refund', '{}', 7, 3, '41', 'refund-transactions', 1, '{}'),
				(26, 'tenant-a', '2026-02-28', 'CM-SOURCE', 'INV-A', 'sales_return', '{}', 7, 3, '42', 'sales-returns', 1, '{}');

			CREATE TABLE transaction_documents (
				id text, company_id text, created_at timestamptz, document_number text,
				status text, kind text, event text, byte_size integer, pdf_sha256 text, storage_key text
			);
			INSERT INTO transaction_documents VALUES
				('archive-a', 'tenant-a', '2025-12-31 16:00:00Z', 'INV-A', 'ready', 'invoice', 'invoice_posted',
					14, repeat('a',64), 'PRIVATE-STORAGE'),
				('archive-b', 'tenant-b', '2025-12-31 16:00:00Z', 'OTHER-TENANT', 'ready', 'invoice', 'invoice_posted',
					14, repeat('a',64), 'OTHER-STORAGE');
			ALTER TABLE transaction_documents ADD COLUMN invoice_id integer, ADD COLUMN payment_id integer,
				ADD COLUMN ready_at timestamptz, ADD COLUMN snapshot jsonb;
			UPDATE transaction_documents SET invoice_id=1, ready_at='2026-01-01T00:00:00Z',
				storage_key='documents/tenant-a/1/invoice/archive-a.pdf',
				snapshot='{"version":1,"receipt":{"companyId":"tenant-a","documentNo":"INV-A","isElectronicInvoice":true,"isDraft":false},"sourceIdentity":{"companyId":"tenant-a","invoiceId":1,"branchId":7,"paymentId":null},"private":"PRIVATE-ARCHIVED"}'
			WHERE id='archive-a';

			CREATE TABLE audit_logs (
				id integer, company_id text, created_at timestamp, entity_name text, entity_id text,
				action text, module text, new_values jsonb
			);
			INSERT INTO audit_logs VALUES
				(31, 'tenant-a', '2025-12-31 16:00:00', 'Invoice', '1', 'post', 'sales-invoice',
					'{"bankNumber":"PRIVATE-AUDIT"}'),
				(32, 'tenant-b', '2025-12-31 16:00:00', 'OTHER-TENANT', '2', 'post', 'sales-invoice', '{}'),
				(33, 'tenant-a', '2026-01-01 16:00:00', 'Company monitoring report', 'tenant-a', 'read', 'bir-monitoring', '{}'),
				(34, 'tenant-a', '2027-01-04 00:00:00', 'continuity-exercise', 'run-a', 'create', 'continuity-exercise',
					'{"exerciseType":"failover","result":"partial","performedOn":"2026-12-28","planVersion":"plan-2.1","evidenceReference":"Exercise-A"}'),
				(35, 'tenant-b', '2027-01-04 00:00:00', 'continuity-exercise', 'run-b', 'create', 'continuity-exercise',
					'{"exerciseType":"failover","result":"partial","performedOn":"2026-12-28","planVersion":"plan-2.1","evidenceReference":"OTHER-TENANT"}'),
				(36, 'tenant-a', '2027-01-04 00:00:00', 'continuity-exercise', 'bad-day', 'create', 'continuity-exercise',
					'{"exerciseType":"failover","result":"partial","performedOn":"2026-02-31","planVersion":"plan-2.1","evidenceReference":"PRIVATE-INVALID"}'),
				(37, 'tenant-a', '2027-01-04 00:00:00', 'continuity-exercise', 'continuity-a', 'create', 'continuity-exercise',
					'{"exerciseType":"continuity","result":"pass","performedOn":"2026-01-01","planVersion":"v2.0","evidenceReference":"BCP-A","notes":"PRIVATE-NOTES"}'),
				(38, 'tenant-a', '2027-01-04 00:00:00', 'continuity-exercise', 'backup-a', 'create', 'continuity-exercise',
					'{"exerciseType":"backup","result":"pass","performedOn":"2026-04-02","planVersion":"v2.0","evidenceReference":"Backup-A"}'),
				(39, 'tenant-a', '2027-01-04 00:00:00', 'continuity-exercise', 'recovery-a', 'create', 'continuity-exercise',
					'{"exerciseType":"recovery","result":"partial","performedOn":"2026-05-17","planVersion":"v3.0","evidenceReference":"Recovery-A"}'),
				(40, 'tenant-a', '2027-01-04 00:00:00', 'continuity-exercise', 'response-a', 'create', 'continuity-exercise',
					'{"exerciseType":"incident-response","result":"fail","performedOn":"2026-11-30","planVersion":"v2.0","evidenceReference":"Response-A"}'),
				(41, 'tenant-a', '2027-01-04 00:00:00', 'continuity-exercise', 'next-year', 'create', 'continuity-exercise',
					'{"exerciseType":"continuity","result":"pass","performedOn":"2027-01-01","planVersion":"v2.1","evidenceReference":"Next-Year"}'),
				(42, 'tenant-a', '2027-01-04 00:00:00', 'continuity-exercise', 'prior-year', 'create', 'continuity-exercise',
					'{"exerciseType":"continuity","result":"pass","performedOn":"2025-12-31","planVersion":"v1.0","evidenceReference":"Prior-Year"}'),
				(43, 'tenant-a', '2027-01-04 00:00:00', 'continuity-exercise', 'bad-type', 'create', 'continuity-exercise',
					'{"exerciseType":"other","result":"pass","performedOn":"2026-04-02","planVersion":"v2.0","evidenceReference":"PRIVATE-BAD-TYPE"}'),
				(44, 'tenant-a', '2027-01-04 00:00:00', 'continuity-exercise', 'bad-result', 'create', 'continuity-exercise',
					'{"exerciseType":"backup","result":"pending","performedOn":"2026-04-02","planVersion":"v2.0","evidenceReference":"PRIVATE-BAD-RESULT"}'),
				(45, 'tenant-a', '2027-01-04 00:00:00', 'continuity-exercise', 'bad-ref', 'create', 'continuity-exercise',
					'{"exerciseType":"backup","result":"pass","performedOn":"2026-04-02","planVersion":"v2.0","evidenceReference":"PRIVATE-/folder"}'),
				(46, 'tenant-a', '2027-01-04 00:00:00', 'continuity-exercise', 'bad-version', 'create', 'continuity-exercise',
					'{"exerciseType":"backup","result":"pass","performedOn":"2026-04-02","planVersion":2,"evidenceReference":"PRIVATE-NUMERIC-VERSION"}'),
				(47, 'tenant-a', '2027-01-04 00:00:00', 'continuity-exercise', 'wrong-action', 'update', 'continuity-exercise',
					'{"exerciseType":"backup","result":"pass","performedOn":"2026-04-02","planVersion":"v2.0","evidenceReference":"PRIVATE-WRONG-ACTION"}');
			ALTER TABLE audit_logs ADD COLUMN branch_id integer, ADD COLUMN terminal_id integer, ADD COLUMN user_id text,
				ADD COLUMN activity text, ADD COLUMN user_agent text;
			UPDATE audit_logs SET branch_id=7, terminal_id=3, user_id='clerk-a', activity='Posted sales invoice',
				user_agent='PRIVATE-DEVICE', new_values=new_values || '{"actorRole":"accountant"}'::jsonb WHERE id=31;
			UPDATE audit_logs SET user_id='exercise-operator' WHERE id=37;

			CREATE TABLE invoice_delivery_events (
				id integer, company_id text, occurred_at timestamp, sales_invoice_id integer, status text, address text
			);
			INSERT INTO invoice_delivery_events VALUES
				(41, 'tenant-a', '2026-01-01', 1, 'sent', 'PRIVATE-EMAIL'),
				(42, 'tenant-b', '2026-01-01', 2, 'sent', 'OTHER-EMAIL'),
				(43, 'tenant-a', '2026-01-01', 2, 'sent', 'CROSS-SCOPE-LEGACY');
		`)
		for (const file of [
			"20261128150000_bir_eis_submissions.sql",
			"20261209120000_eis_document_identity.sql",
			"20261209130000_invoice_audit_dispatch.sql",
		]) {
			await postgres.exec(readFileSync(new URL(file, migrations), "utf8"))
		}
		await postgres.exec(`
			INSERT INTO eis_submissions (
				id, company_id, invoice_id, document_no, status, snapshot, payload_hash,
				created_at, submitted_at, accepted_at, submit_id, attempt_count, retry_count,
				next_retry_at, remote_reference, last_error
			) VALUES
				('f5214480-6ad3-4ebd-82b1-000000000001', 'tenant-a', 1, 'INV-A', 'accepted',
					'{"profile":"cas-v2.1","body":"PRIVATE-TRANSMISSION"}', repeat('a',64),
					'2026-01-01T00:00:00Z', '2026-01-01T00:02:00Z', '2026-01-01T00:03:00Z',
					'20146IT4-20260101-012345abcdef', 1, 0, NULL, 'PRIVATE-INVALID-LEGACY-REF', NULL),
				('f5214480-6ad3-4ebd-82b1-000000000002', 'tenant-b', 2, 'OTHER-TENANT', 'queued',
					'{"profile":"cas-v2.1"}', repeat('b',64), '2026-01-01T00:00:00Z',
					NULL, NULL, NULL, 1, 0, NULL, NULL, NULL),
				('f5214480-6ad3-4ebd-82b1-000000000003', 'tenant-a', 3, 'OUTSIDE-PROFILE', 'queued',
					'{"profile":"other"}', repeat('c',64), '2026-01-01T00:00:00Z',
					NULL, NULL, NULL, 0, 0, NULL, NULL, NULL),
				('f5214480-6ad3-4ebd-82b1-000000000004', 'tenant-a', 5, 'INV-CURRENT', 'needs_review',
					'{"profile":"cas-v2.2","archive":{"private":"PRIVATE-ARCHIVE"}}', repeat('d',64),
					'2026-02-01T00:00:00Z', '2026-02-01T00:01:00Z', NULL,
					'20987654-20260201-012345abcdef', 3, 1, NULL,
					'BIR-20260201080100-LOCAL', 'EIS_PARTIALLY_ACCEPTED'),
				('f5214480-6ad3-4ebd-82b1-000000000005', 'tenant-a', 6, 'PRIVATE-PRIOR-YEAR', 'queued',
					'{"profile":"cas-v2.2"}', repeat('e',64), '2025-12-31T15:59:59Z',
					NULL, NULL, NULL, 0, 0, NULL, NULL, NULL);

			INSERT INTO eis_submission_attempts (
				id, company_id, submission_id, action, attempt_no, status, started_at
			) VALUES
				('fd214480-6ad3-4ebd-82b1-000000000001', 'tenant-a', 'f5214480-6ad3-4ebd-82b1-000000000001',
					'inquiry', 1, 'started', '2026-01-01T00:02:00Z'),
				('fd214480-6ad3-4ebd-82b1-000000000002', 'tenant-a', 'f5214480-6ad3-4ebd-82b1-000000000002',
					'submit', 1, 'started', '2026-01-01T00:02:00Z'),
				('fd214480-6ad3-4ebd-82b1-000000000003', 'tenant-a', 'f5214480-6ad3-4ebd-82b1-000000000004',
					'inquiry', 2, 'started', '2026-02-01T00:02:00Z'),
				('fd214480-6ad3-4ebd-82b1-000000000004', 'tenant-a', 'f5214480-6ad3-4ebd-82b1-000000000004',
					'inquiry', 3, 'started', '2026-02-01T00:04:00Z'),
				('fd214480-6ad3-4ebd-82b1-000000000008', 'tenant-a', 'f5214480-6ad3-4ebd-82b1-000000000004',
					'submit', 1, 'started', '2026-02-01T00:01:00Z');
			INSERT INTO eis_submission_attempts (
				id, company_id, submission_id, action, attempt_no, status, started_at, completed_at,
				http_status, code, acknowledgment_id, acknowledged_at, provider_responded_at,
				document_results, rejection_message
			) VALUES
				('fd214480-6ad3-4ebd-82b1-000000000005', 'tenant-a', 'f5214480-6ad3-4ebd-82b1-000000000001',
					'inquiry', 1, 'accepted', '2026-01-01T00:02:00Z', '2026-01-01T00:03:00Z',
					200, 'EIS_ACCEPTED', NULL, NULL, NULL, '[]', NULL),
				('fd214480-6ad3-4ebd-82b1-000000000006', 'tenant-a', 'f5214480-6ad3-4ebd-82b1-000000000004',
					'inquiry', 2, 'needs_review', '2026-02-01T00:02:00Z', '2026-02-01T00:03:01Z',
					200, 'EIS_PARTIALLY_ACCEPTED', 'BIR-20260201080100-LOCAL', '2026-02-01T00:03:01Z',
					'2026-02-01T00:03:00Z', '[{"invoiceUid":"202602012098765400000015","status":"accepted","code":"SUC001"},{"invoiceUid":"202602012098765400000016","status":"rejected","code":"ERR014"}]',
					'BIR reported a partial result for this submission.'),
				('fd214480-6ad3-4ebd-82b1-000000000007', 'tenant-b', 'f5214480-6ad3-4ebd-82b1-000000000004',
					'inquiry', 3, 'accepted', '2026-02-01T00:04:00Z', '2026-02-01T00:05:01Z',
					200, 'EIS_ACCEPTED', 'BIR-CROSS-SCOPE', '2026-02-01T00:05:01Z',
					'2026-02-01T00:05:00Z', '[]', NULL),
				('fd214480-6ad3-4ebd-82b1-000000000009', 'tenant-a', 'f5214480-6ad3-4ebd-82b1-000000000004',
					'submit', 1, 'awaiting_result', '2026-02-01T00:01:00Z', '2026-02-01T00:01:03Z',
					200, 'EIS_RECEIVED_AWAITING_PROCESSING', 'BIR-20260201080100-LOCAL', '2026-02-01T00:01:03Z',
					'2026-02-01T00:01:02Z', '[]', NULL);
			INSERT INTO eis_dispatch_events VALUES
				('fd214480-6ad3-4ebd-82b1-000000000008', false, '2026-02-01T00:01:01Z');

			CREATE TABLE incident_reports (
				id integer, company_id text, started_at timestamptz, discovered_at timestamptz,
				ended_at timestamptz, classification text, nature text
			);
			INSERT INTO incident_reports VALUES
				(51, 'tenant-a', '2026-01-01Z', NULL, NULL, 'availability', 'PRIVATE-INCIDENT'),
				(52, 'tenant-b', '2026-01-01Z', NULL, NULL, 'security', 'OTHER-INCIDENT');
			CREATE TABLE support_tickets (
				id integer, company_id text, created_at timestamptz, status text, subject text
			);
			INSERT INTO support_tickets VALUES (61, 'tenant-a', '2026-01-01Z', 'resolved', 'PRIVATE-SUPPORT');
			CREATE TABLE operations_probe_samples (
				company_id text, request_id text, observed_at timestamptz, database_query_ms double precision
			);
			INSERT INTO operations_probe_samples VALUES ('tenant-a', 'probe-a', '2025-12-31 16:00:00Z', 13.1);
		`)
		const byKind = {}
		for (const kind of BIR_MONITORING_KINDS) {
			const statement = birMonitoringReportQuery({
				companyId: "tenant-a",
				year: 2026,
				kind,
				page: 1,
			})
			const { sql, params } = dialect.sqlToQuery(statement)
			const { rows } = await postgres.query(sql, params)
			assert.ok(rows.length, kind)
			assert.doesNotMatch(
				JSON.stringify(rows),
				/PRIVATE-|OTHER-TENANT|OUTSIDE-PROFILE|CROSS-SCOPE|documents\/tenant-a/
			)
			for (const row of rows) {
				assert.deepEqual(Object.keys(row), [
					"id",
					"occurredAt",
					"reference",
					"status",
					"detail",
					"amount",
					...(kind === "adjustments" ? ["creditMemoPdfAvailable"] : []),
					...(kind === "transmission" ? ["transmissionEvidence"] : []),
					...(kind === "invoices"
						? ["salesData", "issuedInvoicePdfAvailable", "issuedInvoiceJsonAvailable"]
						: []),
					...(kind === "archive" ? ["archiveMetadata"] : []),
					...(kind === "audit" ? ["auditEvidence"] : []),
					...(kind === "continuity" ? ["continuityEvidence"] : []),
				])
			}
			byKind[kind] = rows
		}
		assert.deepEqual(byKind.invoices[0].salesData, {
			branchId: 7,
			grossAmount: "99999999999999.99",
			discountAmount: "0.02",
			vatableSales: "0.00",
			vatExemptSales: "99999999999999.97",
			zeroRatedSales: "0.00",
			outputVat: "0.00",
			withholdingTax: "15.88",
		})
		assert.deepEqual(byKind.archive[0].archiveMetadata, {
			invoiceId: 1,
			paymentId: null,
			kind: "invoice",
			event: "invoice_posted",
			byteSize: 14,
			pdfSha256: "a".repeat(64),
			readyAt: "2026-01-01T00:00:00.000Z",
		})
		assert.deepEqual(byKind.audit[0].auditEvidence, {
			actorId: "clerk-a",
			actorRole: "accountant",
			branchId: 7,
			terminalId: 3,
			activity: "Posted sales invoice",
		})
		assert.equal(byKind.invoices.length, 1)
		assert.equal(byKind.invoices[0].occurredAt, "2026-01-01")
		assert.equal(byKind.invoices[0].amount, "99999999999999.97")
		assert.equal(byKind.invoices[0].issuedInvoicePdfAvailable, true)
		assert.equal(byKind.invoices[0].issuedInvoiceJsonAvailable, true)
		async function originalInvoice(companyId, invoiceId, includeSnapshot) {
			const { sql, params } = dialect.sqlToQuery(
				birMonitoringIssuedInvoiceQuery(companyId, invoiceId, includeSnapshot)
			)
			return (await postgres.query(sql, params)).rows[0]
		}
		const pdf = await originalInvoice("tenant-a", 1, false)
		assert.equal(pdf.pdfReady, true)
		assert.equal(pdf.pdfSha256, "a".repeat(64))
		assert.equal(pdf.snapshot, null)
		assert.equal((await originalInvoice("tenant-a", 1, true)).snapshot.receipt.documentNo, "INV-A")
		assert.equal(await originalInvoice("tenant-b", 1, true), undefined)
		assert.equal(await originalInvoice("tenant-a", 4, true), undefined)
		const invoicesQuery = dialect.sqlToQuery(
			birMonitoringReportQuery({ companyId: "tenant-a", year: 2026, kind: "invoices", page: 1 })
		)
		await postgres.exec("UPDATE transaction_documents SET status='pending' WHERE id='archive-a'")
		const {
			rows: [pendingPdf],
		} = await postgres.query(invoicesQuery.sql, invoicesQuery.params)
		assert.equal(pendingPdf.issuedInvoicePdfAvailable, false)
		assert.equal(pendingPdf.issuedInvoiceJsonAvailable, true)
		await postgres.exec(
			"UPDATE transaction_documents SET snapshot=jsonb_set(snapshot,'{sourceIdentity,branchId}','8') WHERE id='archive-a'"
		)
		const {
			rows: [wrongBranch],
		} = await postgres.query(invoicesQuery.sql, invoicesQuery.params)
		assert.equal(wrongBranch.issuedInvoicePdfAvailable, false)
		assert.equal(wrongBranch.issuedInvoiceJsonAvailable, false)
		assert.equal(await originalInvoice("tenant-a", 1, false), undefined)
		assert.equal(byKind.adjustments[0].amount, "20.99")
		assert.deepEqual(
			byKind.adjustments.filter(row => row.creditMemoPdfAvailable).map(row => row.id),
			["21"]
		)
		for (const documentId of [21, 22, 23, 24, 25, 26, 99]) {
			const statement = dialect.sqlToQuery(birMonitoringCreditMemoQuery("tenant-a", documentId))
			const { rows } = await postgres.query(statement.sql, statement.params)
			assert.equal(rows.length, documentId === 21 ? 1 : 0, `Credit Memo ${documentId}`)
			if (rows.length) {
				assert.equal(rows[0].documentNo, "CM-A")
				assert.equal(rows[0].branchId, 7)
				assert.equal(rows[0].adjustmentSnapshot.adjustmentAmount, "20.99")
			}
		}
		assert.equal(byKind.payments.length, 1)
		assert.equal(byKind.payments[0].occurredAt, "2025-12-31T16:00:00.000Z")
		assert.equal(byKind.audit.length, 1)
		assert.equal(byKind.delivery.find(row => row.id === "43").reference, "Invoice 2")
		assert.equal(byKind.transmission.length, 6)
		const transmissions = Object.fromEntries(byKind.transmission.map(row => [row.id, row]))
		const legacy = transmissions["submission-f5214480-6ad3-4ebd-82b1-000000000001"]
		assert.match(legacy.detail, /Accepted 2026-01-01T00:03:00Z/)
		assert.equal(legacy.transmissionEvidence.profile, "cas-v2.1")
		assert.equal(legacy.transmissionEvidence.acknowledgmentId, null)
		assert.equal(
			new Date(legacy.transmissionEvidence.acceptedAt).toISOString(),
			"2026-01-01T00:03:00.000Z"
		)
		const legacyAttempt = transmissions["attempt-fd214480-6ad3-4ebd-82b1-000000000001"]
		assert.equal(legacyAttempt.status, "accepted")
		assert.equal(legacyAttempt.transmissionEvidence.httpStatus, 200)
		assert.equal(legacyAttempt.transmissionEvidence.acknowledgedAt, null)
		const current =
			transmissions["submission-f5214480-6ad3-4ebd-82b1-000000000004"].transmissionEvidence
		assert.equal(current.profile, "cas-v2.2")
		assert.equal(current.submissionId, "f5214480-6ad3-4ebd-82b1-000000000004")
		assert.equal(current.payloadSha256, "d".repeat(64))
		assert.equal(new Date(current.queuedAt).toISOString(), "2026-02-01T00:00:00.000Z")
		assert.equal(new Date(current.submittedAt).toISOString(), "2026-02-01T00:01:00.000Z")
		assert.equal(current.acceptedAt, null)
		assert.equal(current.attemptCount, 3)
		assert.equal(current.retryCount, 1)
		const dispatch =
			transmissions["attempt-fd214480-6ad3-4ebd-82b1-000000000008"].transmissionEvidence
		assert.equal(dispatch.submissionId, current.submissionId)
		assert.equal(dispatch.action, "submit")
		assert.equal(dispatch.isRetransmission, false)
		assert.equal(new Date(dispatch.preparedAt).toISOString(), "2026-02-01T00:01:01.000Z")
		const currentAttempt = transmissions["attempt-fd214480-6ad3-4ebd-82b1-000000000003"]
		const evidence = currentAttempt.transmissionEvidence
		assert.equal(currentAttempt.status, "needs_review")
		assert.equal(evidence.attemptNo, 2)
		assert.equal(evidence.action, "inquiry")
		assert.equal(evidence.resultCode, "EIS_PARTIALLY_ACCEPTED")
		assert.equal(evidence.acknowledgmentId, "BIR-20260201080100-LOCAL")
		assert.equal(new Date(evidence.acknowledgedAt).toISOString(), "2026-02-01T00:03:01.000Z")
		assert.equal(new Date(evidence.providerRespondedAt).toISOString(), "2026-02-01T00:03:00.000Z")
		assert.equal(new Date(evidence.completedAt).toISOString(), "2026-02-01T00:03:01.000Z")
		assert.equal(evidence.rejectionMessage, "BIR reported a partial result for this submission.")
		assert.deepEqual(evidence.documentResults, [
			{ invoiceUid: "202602012098765400000015", status: "accepted", code: "SUC001" },
			{ invoiceUid: "202602012098765400000016", status: "rejected", code: "ERR014" },
		])
		const unmatchedAttempt = transmissions["attempt-fd214480-6ad3-4ebd-82b1-000000000004"]
		assert.equal(unmatchedAttempt.status, "started")
		assert.equal(unmatchedAttempt.transmissionEvidence.acknowledgmentId, null)
		assert.equal(unmatchedAttempt.transmissionEvidence.completedAt, null)
		assert.equal(unmatchedAttempt.transmissionEvidence.preparedAt, null)
		assert.deepEqual(
			byKind.monitoring.map(row => row.status),
			["partial", "fail", "partial", "pass", "resolved", "open", "sampled", "pass"]
		)
		assert.match(byKind.monitoring[0].detail, /failover · 2026-12-28 · Plan plan-2.1/)
		assert.equal(byKind.monitoring[0].reference, "Exercise-A")

		assert.deepEqual(
			byKind.continuity.map(row => row.continuityEvidence.exerciseType),
			["failover", "incident-response", "recovery", "backup", "continuity"]
		)
		const continuity = byKind.continuity.at(-1)
		assert.equal(continuity.occurredAt, "2026-01-01")
		assert.equal(continuity.reference, "BCP-A")
		assert.equal(continuity.status, "pass")
		assert.equal(continuity.amount, null)
		assert.deepEqual(continuity.continuityEvidence, {
			exerciseType: "continuity",
			performedOn: "2026-01-01",
			result: "pass",
			planVersion: "v2.0",
			evidenceReference: "BCP-A",
			recordedAt: "2027-01-04T00:00:00.000Z",
			recordedBy: "exercise-operator",
		})
		async function continuityReferences(overrides) {
			const statement = dialect.sqlToQuery(
				birMonitoringReportQuery({
					companyId: "tenant-a",
					year: 2026,
					kind: "continuity",
					page: 1,
					...overrides,
				})
			)
			const { rows } = await postgres.query(statement.sql, statement.params)
			return rows.map(row => row.reference)
		}
		assert.deepEqual(await continuityReferences({ exerciseType: "backup", status: "pass" }), [
			"Backup-A",
		])
		assert.deepEqual(await continuityReferences({ exerciseType: "backup", status: "fail" }), [])
		assert.deepEqual(await continuityReferences({ companyId: "tenant-b" }), ["OTHER-TENANT"])
		assert.deepEqual(await continuityReferences({ year: 2027 }), ["Next-Year"])
		assert.deepEqual(await continuityReferences({ year: 2025 }), ["Prior-Year"])

		const filtered = dialect.sqlToQuery(
			birMonitoringReportQuery({
				companyId: "tenant-a",
				year: 2026,
				kind: "monitoring",
				page: 1,
				status: "sampled",
			})
		)
		const { rows } = await postgres.query(filtered.sql, filtered.params)
		assert.deepEqual(
			rows.map(row => row.status),
			["sampled"]
		)

		await postgres.exec(`
			ALTER TABLE audit_logs ADD COLUMN old_values jsonb;
			CREATE TABLE refund_transactions (id integer, sales_invoice_id integer);
			INSERT INTO sales_invoice (id,company_id,invoice_no,branch_id,record_origin)
				VALUES (5,'tenant-a','INV-CURRENT',7,'system_issued');
			INSERT INTO transaction_documents (id,company_id,invoice_id,created_at,document_number,kind,event)
				VALUES ('archive-cas','tenant-a',5,'2026-02-01T00:00:00Z','INV-CURRENT','invoice','invoice_posted');
			INSERT INTO audit_logs (id,company_id,created_at,entity_name,entity_id,action,module,new_values)
				VALUES (71,'tenant-a','2026-02-01T00:02:00Z','eis_submission',
					'f5214480-6ad3-4ebd-82b1-000000000004','update','bir_eis','{"status":"queued","message":"PRIVATE-PROVIDER"}'),
				(72,'tenant-b','2026-02-01T00:02:00Z','eis_submission',
					'f5214480-6ad3-4ebd-82b1-000000000004','update','bir_eis','{"status":"OTHER-TENANT"}');
		`)
		const { bytes } = await exportInvoiceAudit(postgres, 5)
		const downloaded = JSON.parse(bytes.toString("utf8"))
		assert.equal(downloaded.invoice.number, "INV-CURRENT")
		assert.deepEqual(
			downloaded.events.map(event => event.id),
			[71]
		)
		assert.doesNotMatch(bytes.toString("utf8"), /PRIVATE-|OTHER-TENANT|CROSS-SCOPE/)
		assert.equal(downloaded.transmissions.length, 1)
		const [submitted, completed, started] = downloaded.transmissions[0].attempts
		assert.equal(submitted.action, "submit")
		assert.equal(new Date(submitted.preparedAt).toISOString(), "2026-02-01T00:01:01.000Z")
		assert.equal(submitted.isRetransmission, false)
		assert.equal(completed.attemptNo, 2)
		assert.equal(completed.acknowledgmentId, "BIR-20260201080100-LOCAL")
		assert.equal(completed.preparedAt, null)
		assert.equal(completed.documentResults[1].code, "ERR014")
		assert.equal(started.status, "started")
		assert.equal(started.acknowledgmentId, null)
	} finally {
		await postgres.close()
	}
})

async function exportInvoiceAudit(postgres, id) {
	const source = ts.transpileModule(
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
	).outputText
	const module = { exports: {} }
	const mocks = {
		"@repo/db/client": {
			createDBClient: () => ({
				transaction: callback =>
					postgres.transaction(client =>
						callback({
							execute(query) {
								const { sql, params } = dialect.sqlToQuery(query)
								return client.query(sql, params)
							},
						})
					),
			}),
		},
		"@/common/audit/record-workspace-audit": { recordWorkspaceAudit: async () => 81 },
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
	vm.runInNewContext(source, {
		exports: module.exports,
		Buffer,
		require: name => (Object.hasOwn(mocks, name) ? mocks[name] : fromBackend(name)),
	})
	const service = new module.exports.InvoiceAuditExportService()
	return service.export("admin", id)
}
