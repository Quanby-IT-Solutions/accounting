import { spawnSync } from "node:child_process"
import { and, eq, or, sql } from "drizzle-orm"
import { drizzle } from "drizzle-orm/node-postgres"
import { PgDialect } from "drizzle-orm/pg-core"

import {
	ExportAccountingAuditEventsSchema,
	PageAccountingAuditEventsSchema,
	RecordAccountingAuditOutputSchema,
	SearchAccountingAuditEventsSchema,
} from "@repo/contracts/accounting-audit-schema"
import { auditLogs, salesInvoices } from "@repo/db/schema"

import {
	auditFilterEvidence,
	auditReferenceValue,
	invoiceAuditQuery,
	manilaAuditRange,
	matchesAuditText,
	recordedInvoiceFilter,
} from "./accounting-audit-filters"
import { AccountingAuditService } from "./accounting-audit.service"

const auditSchema = `
			create table sales_invoice (id integer, company_id text, branch_id integer, invoice_no text,
				receipt_no text, transaction_no text, status text, record_origin text, source_reference text,
				source_customer_name text, source_customer_tin text, customer_id integer,
				canonical_journal_entry_id integer);
			create table customers (id integer, company_id text, name text, tin text);
			create table transaction_documents (id text, company_id text, invoice_id integer, kind text,
				event text, snapshot jsonb, created_at timestamp);
			create table audit_logs (id integer, company_id text, branch_id integer, entity_name text,
				entity_id text, new_values jsonb, old_values jsonb);
			create table invoice_delivery_events (id integer, company_id text, sales_invoice_id integer);
			create table gl_journal_entries (id integer, company_id text, source_document_type text,
				source_document_id text);
			create table sales_payments (id integer, sales_invoice_id integer);
			create table sales_returns (id integer, sales_invoice_id integer);
			create table void_transactions (id integer, sales_invoice_id integer);
			create table refund_transactions (id integer, sales_invoice_id integer);
`

function queryIdentities(setup: string, queries: { sql: string; params: unknown[] }[]) {
	// PGlite loads bundled WASM and SQL outside the Jest module VM.
	const child = spawnSync(
		process.execPath,
		[
			"--input-type=module",
			"--eval",
			`
		import { readFileSync } from 'node:fs'
		import { PGlite } from '@electric-sql/pglite'
		const { setup, queries } = JSON.parse(readFileSync(0, 'utf8'))
		const db = new PGlite()
		try {
			await db.exec(setup)
			const ids = []
			for (const { sql, params } of queries) {
				const { rows } = await db.query(sql, params)
				ids.push(rows.map(row => row.id))
			}
				process.stdout.write(JSON.stringify(ids))
			} catch (error) {
				process.stderr.write([error.code, error.message].filter(Boolean).join(': '))
				process.exitCode = 1
			} finally {
			await db.close()
		}
	`,
		],
		{ input: JSON.stringify({ setup, queries }), encoding: "utf8" }
	)
	if (child.status !== 0) throw new Error(child.stderr || child.error?.message)
	return JSON.parse(child.stdout) as number[][]
}

describe("unified audit search", () => {
	it("accepts a trimmed query on each body-based route", () => {
		const filters = { query: "  Example Buyer  ", dateFrom: "2026-12-10" }
		const expected = { query: "Example Buyer", dateFrom: "2026-12-10" }
		expect(SearchAccountingAuditEventsSchema.parse(filters)).toMatchObject(expected)
		expect(ExportAccountingAuditEventsSchema.parse(filters)).toMatchObject(expected)
		expect(
			RecordAccountingAuditOutputSchema.parse({ filters, format: "pdf", recordCount: 1 }).filters
		).toMatchObject(expected)
		expect(PageAccountingAuditEventsSchema.safeParse(filters).success).toBe(false)
		expect(SearchAccountingAuditEventsSchema.safeParse({ query: "x".repeat(201) }).success).toBe(
			false
		)
	})

	it("masks every submitted query regardless of its format in export evidence", () => {
		const filters = ExportAccountingAuditEventsSchema.parse({
			query: "123-456-789-000",
			dateFrom: "2026-12-10",
		})
		expect(auditFilterEvidence(filters)).toEqual({ ...filters, query: "[masked]" })
	})

	it("matches literal invoice numbers, archived buyers, complete TINs, and safe references in scope", () => {
		const setup = `
			${auditSchema}
			insert into customers values (1, 'company', 'New buyer name', '712-345-678');
			insert into sales_invoice values
				(1, 'company', 2, 'SI-%_00047', 'SI-%_00047', 'TX-1', 'posted', 'system_issued',
					null, null, null, 1, 20),
				(2, 'company', 3, 'SI-X00047', 'SI-X00047', 'TX-2', 'posted', 'system_issued',
					null, 'Original Buyer', '123-456-789-000', null, null);
			insert into transaction_documents values
				('archived-doc', 'company', 1, 'invoice', 'invoice_posted',
				'{"receipt":{"customerName":"Original Buyer","customerTin":"123-456-789-000"}}', '2026-12-10');
			insert into invoice_delivery_events values (8, 'company', 1);
			insert into sales_payments values (10, 2);
			insert into audit_logs values
				(1, 'company', 2, 'sales_invoice', '1', '{}', '{}'),
				(2, 'company', 2, 'invoice_delivery_events', '8', '{}', '{}'),
				(3, 'company', 2, 'transaction_documents', 'archived-doc', '{}', '{}'),
				(4, 'company', 2, 'sales_payment', '10', '{}', '{}'),
				(5, 'company', 2, 'z_reading', 'five', '{"readingNo":"READ-42","documentToken":"secret"}', '{}'),
				(6, 'company', 2, 'z_reading', 'six', '{"referenceNo":"NEW-42","readingNo":"READ-42"}', '{}');
		`
		const queries = [
			"%_00047",
			"original buyer",
			"123456789000",
			"123-456",
			"New buyer name",
			"READ-42",
			"secret",
		].map(query =>
			new PgDialect().sqlToQuery(sql`
			select ${auditLogs.id} as id from ${auditLogs}
			where ${and(
				eq(auditLogs.companyId, "company"),
				eq(auditLogs.branchId, 2),
				or(
					recordedInvoiceFilter(
						and(
							eq(salesInvoices.companyId, "company"),
							eq(salesInvoices.branchId, 2),
							invoiceAuditQuery(query)
						)!
					),
					matchesAuditText(query, auditReferenceValue)
				)
			)}
			order by ${auditLogs.id}
		`)
		)
		expect(queryIdentities(setup, queries)).toEqual([
			[1, 2, 3],
			[1, 2, 3],
			[1, 2, 3],
			[],
			[],
			[5],
			[],
		])
	})

	it("searches the generated void, refund and return record queries", async () => {
		const setup = `
			${auditSchema}
			alter table sales_invoice add column terminal_id integer, add column net_amount numeric;
			create table users (id text, name text, role text);
			alter table void_transactions add column requested_by_id text, add column void_no text,
				add column created_at timestamp, add column voided_at timestamp;
			alter table refund_transactions add column processed_by_id text, add column refund_no text,
				add column refund_amount numeric, add column created_at timestamp, add column refunded_at timestamp;
			alter table sales_returns add column processed_by_id text, add column return_no text,
				add column return_amount numeric, add column created_at timestamp, add column returned_at timestamp;
			insert into sales_invoice (id, company_id, branch_id, invoice_no, record_origin, status, source_customer_name)
				values (1, 'company', 2, 'SI-00047', 'system_issued', 'posted', 'Adjustment Buyer'),
					(2, 'company', 3, 'SI-00048', 'system_issued', 'posted', 'Adjustment Buyer');
			insert into users values ('actor', 'Sample User', 'accountant');
			insert into void_transactions values
				(11, 1, 'actor', 'VOID-11', '2026-12-10', '2026-12-10'),
				(21, 2, 'actor', 'VOID-21', '2026-12-10', '2026-12-10');
			insert into refund_transactions values (12, 1, 'actor', 'REFUND-12', 50, '2026-12-10', '2026-12-10');
			insert into sales_returns values (13, 1, 'actor', 'RETURN-13', 50, '2026-12-10', '2026-12-10');
		`
		const sources = new Set(["voids", "refunds", "returns"])
		const queries: { sql: string; params: unknown[] }[] = []
		const service: AccountingAuditService = Object.assign(
			Object.create(AccountingAuditService.prototype),
			{
				db: drizzle.mock(),
				sourceRows: async (label: string, query: { toSQL: () => (typeof queries)[number] }) => {
					if (sources.has(label)) queries.push(query.toSQL())
					return []
				},
			}
		)
		const workspace = { companyId: "company", branchId: 2, role: "accountant", isAdmin: false }
		for (const query of ["Adjustment Buyer", "Posted void VOID-11"]) {
			await service["derivedEvents"](
				workspace,
				{ query, limit: 50 },
				{
					branch: { branchId: 2, includeUnassignedBranch: false },
					invoiceScope: and(eq(salesInvoices.companyId, "company"), eq(salesInvoices.branchId, 2)),
					invoiceFilter: undefined,
					dates: manilaAuditRange({}),
					query,
					invoiceQuery: invoiceAuditQuery(query),
				}
			)
		}
		expect(queryIdentities(setup, queries)).toEqual([[11], [12], [13], [11], [], []])
	})
})
