import { createHash } from "node:crypto"
import type pg from "pg"

import {
	LEGACY_INVOICE_TABLES,
	SCHEMA_PUSH_PRESERVED_LEGACY_INVOICE_TABLES,
} from "./schema-push-filters.js"

export { LEGACY_INVOICE_TABLES }

const protectedTables = [
	"sales_invoice",
	"sales_invoice_line",
	"purchase_invoice",
	"purchase_invoice_line",
	"sales_payments",
	"ap_vouchers",
	"journal_entries",
	"journal_entry_lines",
	"gl_journal_entries",
	"gl_journal_entry_lines",
	"journal_batches",
	"journal_batch_lines",
	"journal_batch_audit_events",
	"looseleaf_source_documents",
	"tax_computation_records",
] as const
type QueryClient = Pick<pg.Client, "query">
type CommandClient = Pick<pg.Client, "query" | "connect" | "end">
type Fingerprint = { count: number; sha256: string }
type SourceState = Record<string, Fingerprint & { provenanceSha256: string }>
type SourceRow = {
	id: string
	record_json: string
	company_id: string | null
	ownership_evidence: Record<string, unknown>
	ownership_conflict: boolean
}
const digest = (rows: string[]) => createHash("sha256").update(JSON.stringify(rows)).digest("hex")
const provenance = (row: Pick<SourceRow, "company_id" | "ownership_evidence">) =>
	JSON.stringify({ companyId: row.company_id, evidence: row.ownership_evidence })
const reason = "Exact duplicate invoice source evidence preserved for later reconciliation."

export class InvoiceRetirementError extends Error {
	constructor(public readonly code: string) {
		super(code)
		this.name = "InvoiceRetirementError"
	}
}

/**
 * Generic schema push must not drop live source evidence before reviewed retirement.
 * Live legacy tables are allowed only when the schema push excludes them, so push
 * leaves them (and their rows/constraints) untouched; any live legacy table that
 * push would manage still fails closed.
 */
export async function assertInvoiceRetirementPushReady(
	client: QueryClient,
	preservedBySchemaPush: readonly string[] = SCHEMA_PUSH_PRESERVED_LEGACY_INVOICE_TABLES
) {
	const result = await client.query<{ name: string }>(
		"SELECT name FROM unnest($1::text[]) name WHERE to_regclass('public.'||name) IS NOT NULL",
		[[...LEGACY_INVOICE_TABLES]]
	)
	if (!Array.isArray(result.rows))
		throw new InvoiceRetirementError("INVOICE_RETIREMENT_REQUIRED_BEFORE_SCHEMA_PUSH")
	const live = result.rows.map(row => row.name)
	if (live.some(name => !preservedBySchemaPush.includes(name)))
		throw new InvoiceRetirementError("INVOICE_RETIREMENT_REQUIRED_BEFORE_SCHEMA_PUSH")
	return { preservedLegacyTables: live }
}

/** Explicit operator DDL, never an application-startup hook or migration file. */
export const RETIRED_ACCOUNTING_RECORDS_DDL = `
CREATE TABLE IF NOT EXISTS public.retired_accounting_records (
 source_table text NOT NULL, source_record_id text NOT NULL,
 company_id text CONSTRAINT retired_accounting_records_company_id_companies_id_fk REFERENCES public.companies(id) ON DELETE RESTRICT,
 record_json text NOT NULL, record_data jsonb NOT NULL, record_sha256 text NOT NULL,
 ownership_evidence jsonb NOT NULL, archive_reason text NOT NULL, archived_by text NOT NULL,
 archived_at timestamptz NOT NULL DEFAULT now(),
 CONSTRAINT retired_accounting_records_pkey PRIMARY KEY(source_table,source_record_id),
 CONSTRAINT retired_accounting_record_payload_check CHECK(record_data=record_json::jsonb AND record_sha256=encode(sha256(convert_to(record_json,'UTF8')),'hex'))
);
CREATE INDEX IF NOT EXISTS retired_accounting_records_company_source_idx ON public.retired_accounting_records(company_id,source_table);
CREATE OR REPLACE FUNCTION public.prevent_retired_accounting_record_mutation() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 IF TG_OP='TRUNCATE' AND NOT EXISTS(SELECT 1 FROM public.retired_accounting_records) THEN RETURN NULL; END IF;
 RAISE EXCEPTION 'Retired accounting source evidence is immutable' USING ERRCODE='55000';
END;
$$;
DROP TRIGGER IF EXISTS retired_accounting_records_immutable ON public.retired_accounting_records;
CREATE TRIGGER retired_accounting_records_immutable BEFORE UPDATE OR DELETE ON public.retired_accounting_records
 FOR EACH ROW EXECUTE FUNCTION public.prevent_retired_accounting_record_mutation();
DROP TRIGGER IF EXISTS retired_accounting_records_no_truncate ON public.retired_accounting_records;
CREATE TRIGGER retired_accounting_records_no_truncate BEFORE TRUNCATE ON public.retired_accounting_records
 FOR EACH STATEMENT EXECUTE FUNCTION public.prevent_retired_accounting_record_mutation();
`

async function sourceRows(client: QueryClient, table: string): Promise<SourceRow[]> {
	const ap = table.startsWith("ap_")
	const header = table === "ap_invoices" || table === "ar_invoices"
	const relation = header
		? `public.${table} t`
		: `public.${table} t LEFT JOIN public.${ap ? "ap_invoices" : "ar_invoices"} h ON h.id=t.invoice_id`
	const h = header ? "t" : "h"
	const ownershipJoin = ap
		? `LEFT JOIN public.suppliers party ON party.id=${h}.supplier_id`
		: `LEFT JOIN public.customers party ON party.id=${h}.customer_id LEFT JOIN public.sales_invoice original ON original.id=${h}.source_sales_invoice_id`
	const company = ap ? "party.company_id" : "coalesce(party.company_id,original.company_id)"
	const conflict = ap
		? "false"
		: "(party.company_id IS NOT NULL AND original.company_id IS NOT NULL AND party.company_id<>original.company_id)"
	const tax = table.endsWith("_lines")
		? `(SELECT jsonb_build_object('id',tax.id,'recordJson',row_to_json(tax)::text,'sha256',encode(sha256(convert_to(row_to_json(tax)::text,'UTF8')),'hex')) FROM public.tax_types tax WHERE tax.id=t.tax_type_id)`
		: "NULL::jsonb"
	const links = ap
		? `(SELECT coalesce(jsonb_agg(jsonb_build_object('batchId',b.id,'companyId',b.company_id,'journalEntryId',b.journal_entry_id,'sourceModule',b.source_module,'sourceDocumentType',b.source_document_type,'sourceRecordId',b.source_record_id) ORDER BY b.id),'[]'::jsonb) FROM public.journal_batches b WHERE b.source_module='accounts-payable' AND b.source_document_type='transaction' AND b.source_record_id=${h}.invoice_no)`
		: "'[]'::jsonb"
	const result =
		await client.query<SourceRow>(`SELECT t.id::text,row_to_json(t)::text AS record_json,${company} AS company_id,${conflict} AS ownership_conflict,
 jsonb_build_object('basis','${ap ? "supplier.company_id" : "customer.company_id / source_sales_invoice.company_id"}','headerTable','${ap ? "ap_invoices" : "ar_invoices"}','headerId',${h}.id,'partyId',${h}.${ap ? "supplier_id" : "customer_id"},'partyCompanyId',party.company_id,'sourceInvoiceCompanyId',${ap ? "NULL::text" : "original.company_id"},'filingTaxTypeSnapshot',${tax},'exactReferenceJournalBatches',${links},'genericNumericIdsRemapped',false) AS ownership_evidence
 FROM ${relation} ${ownershipJoin} ORDER BY t.id`)
	return result.rows
}

async function collectSources(client: QueryClient) {
	const presence = await client.query<{ name: string; present: boolean }>(
		"SELECT name,to_regclass('public.'||name) IS NOT NULL AS present FROM unnest($1::text[]) name",
		[[...LEGACY_INVOICE_TABLES]]
	)
	const found = presence.rows.filter(row => row.present).length
	if (found !== 0 && found !== LEGACY_INVOICE_TABLES.length)
		throw new InvoiceRetirementError("INVOICE_RETIREMENT_PARTIAL_SOURCE_SCHEMA")
	const rows: Record<string, SourceRow[]> = {}
	const sourceState: SourceState = {}
	if (found)
		for (const table of LEGACY_INVOICE_TABLES) {
			rows[table] = await sourceRows(client, table)
			sourceState[table] = {
				count: rows[table].length,
				sha256: digest(rows[table].map(row => row.record_json)),
				provenanceSha256: digest(rows[table].map(provenance)),
			}
		}
	return { retired: found === 0, rows, sourceState }
}

/** Read-only review plan: counts/hashes and ownership provenance, no record payloads. */
export async function inspectInvoiceRetirement(client: QueryClient) {
	const source = await collectSources(client)
	return {
		status: source.retired ? "retired" : "pending",
		sourceState: source.sourceState,
		ownership: Object.entries(source.rows).flatMap(([table, rows]) =>
			rows.map(row => ({
				sourceTable: table,
				sourceRecordId: row.id,
				companyId: row.company_id,
				conflict: row.ownership_conflict,
				evidence: row.ownership_evidence,
			}))
		),
	}
}

async function fingerprints(client: QueryClient) {
	const values: Record<string, Fingerprint> = {}
	for (const table of protectedTables) {
		const rows = await client.query<{ payload: string }>(
			`SELECT row_to_json(t)::text AS payload FROM public.${table} t ORDER BY id`
		)
		values[table] = { count: rows.rows.length, sha256: digest(rows.rows.map(row => row.payload)) }
	}
	return values
}

async function protectedConstraints(
	client: QueryClient,
	tables: readonly string[] = protectedTables
) {
	return (
		await client.query(
			"SELECT oid::text,conrelid::text,confrelid::text,pg_get_constraintdef(oid) AS definition FROM pg_constraint WHERE conrelid=ANY(SELECT to_regclass('public.'||name) FROM unnest($1::text[]) name) ORDER BY oid",
			[[...tables]]
		)
	).rows
}

function approvedState(value: SourceState | undefined): value is SourceState {
	return (
		!!value &&
		Object.keys(value).length === LEGACY_INVOICE_TABLES.length &&
		LEGACY_INVOICE_TABLES.every(
			table =>
				value[table] &&
				Number.isInteger(value[table].count) &&
				value[table].count >= 0 &&
				/^[a-f0-9]{64}$/.test(value[table].sha256) &&
				/^[a-f0-9]{64}$/.test(value[table].provenanceSha256)
		)
	)
}

async function verifyArchive(client: QueryClient, expected: SourceState) {
	for (const table of LEGACY_INVOICE_TABLES) {
		const archive = await client.query<SourceRow>(
			"SELECT record_json,company_id,ownership_evidence FROM public.retired_accounting_records WHERE source_table=$1 ORDER BY (record_data->>'id')::integer",
			[table]
		)
		if (
			archive.rows.length !== expected[table]!.count ||
			digest(archive.rows.map(row => row.record_json)) !== expected[table]!.sha256 ||
			digest(archive.rows.map(provenance)) !== expected[table]!.provenanceSha256
		)
			throw new InvoiceRetirementError("INVOICE_RETIREMENT_ARCHIVE_VERIFICATION_FAILED")
	}
}

/** Owns a dedicated connection. Explicit archive-only preserves live legacy tables. */
export async function runInvoiceRetirement(
	client: CommandClient,
	options: {
		apply?: boolean
		archiveOnly?: boolean
		expectedDatabase?: string
		approvedSources?: SourceState
	} = {}
) {
	if (options.apply && options.archiveOnly)
		throw new InvoiceRetirementError("INVOICE_RETIREMENT_MODES_EXCLUSIVE")
	const mutating = options.apply || options.archiveOnly
	if (mutating && (!options.expectedDatabase || !approvedState(options.approvedSources)))
		throw new InvoiceRetirementError("INVOICE_RETIREMENT_REVIEWED_PLAN_REQUIRED")
	let transaction = false
	try {
		await client.connect()
		const identity = await client.query<{ name: string }>("SELECT current_database() AS name")
		if (options.expectedDatabase && identity.rows[0]?.name !== options.expectedDatabase)
			throw new InvoiceRetirementError("INVOICE_RETIREMENT_TARGET_MISMATCH")
		await client.query(mutating ? "BEGIN" : "BEGIN READ ONLY")
		transaction = true
		await client.query("SET LOCAL lock_timeout='3s'")
		await client.query("SET LOCAL statement_timeout='30s'")
		await client.query("SET LOCAL search_path=public,pg_catalog")
		if (!mutating) {
			const result = await inspectInvoiceRetirement(client)
			await client.query("COMMIT")
			transaction = false
			return { ...result, applied: false }
		}
		await client.query("SELECT pg_advisory_xact_lock(719304697)")
		const initial = await collectSources(client)
		if (initial.retired) {
			await verifyArchive(client, options.approvedSources!)
			await client.query("COMMIT")
			transaction = false
			return { status: "retired", applied: false, sourceState: options.approvedSources }
		}
		await client.query(
			`LOCK TABLE ${LEGACY_INVOICE_TABLES.map(table => `public.${table}`).join(",")} IN ACCESS EXCLUSIVE MODE`
		)
		await client.query(
			`LOCK TABLE ${[...protectedTables, "suppliers", "customers", "companies", "tax_types"].map(table => `public.${table}`).join(",")} IN SHARE MODE`
		)
		const before = await collectSources(client)
		for (const table of LEGACY_INVOICE_TABLES)
			if (
				before.sourceState[table]!.count !== options.approvedSources![table]!.count ||
				before.sourceState[table]!.sha256 !== options.approvedSources![table]!.sha256 ||
				before.sourceState[table]!.provenanceSha256 !==
					options.approvedSources![table]!.provenanceSha256
			)
				throw new InvoiceRetirementError("INVOICE_RETIREMENT_SOURCE_CHANGED")
		if (Object.values(before.rows).some(rows => rows.some(row => row.ownership_conflict)))
			throw new InvoiceRetirementError("INVOICE_RETIREMENT_OWNERSHIP_CONFLICT")
		const dependencies = await client.query(
			"SELECT 1 FROM pg_constraint WHERE contype='f' AND confrelid=ANY(SELECT to_regclass('public.'||name) FROM unnest($1::text[]) name) AND NOT(conrelid=ANY(SELECT to_regclass('public.'||name) FROM unnest($1::text[]) name)) LIMIT 1",
			[[...LEGACY_INVOICE_TABLES]]
		)
		if (!options.archiveOnly && dependencies.rows.length)
			throw new InvoiceRetirementError("INVOICE_RETIREMENT_EXTERNAL_REFERENCE")
		const protectedBefore = await fingerprints(client)
		const constraintsBefore = await protectedConstraints(client)
		const sourceConstraintsBefore = options.archiveOnly
			? await protectedConstraints(client, LEGACY_INVOICE_TABLES)
			: null
		await client.query(RETIRED_ACCOUNTING_RECORDS_DDL)
		let archivedRows = 0
		for (const table of LEGACY_INVOICE_TABLES)
			for (const row of before.rows[table]!) {
				const hash = createHash("sha256").update(row.record_json).digest("hex")
				const values = [
					table,
					row.id,
					row.company_id,
					row.record_json,
					hash,
					JSON.stringify(row.ownership_evidence),
					reason,
				]
				const inserted = await client.query(
					"INSERT INTO public.retired_accounting_records(source_table,source_record_id,company_id,record_json,record_data,record_sha256,ownership_evidence,archive_reason,archived_by) VALUES($1,$2,$3,$4::text,$4::text::jsonb,$5,$6::jsonb,$7,current_user) ON CONFLICT(source_table,source_record_id) DO NOTHING RETURNING source_record_id",
					values
				)
				archivedRows += inserted.rows.length
				const same = await client.query(
					"SELECT 1 FROM public.retired_accounting_records WHERE source_table=$1 AND source_record_id=$2 AND company_id IS NOT DISTINCT FROM $3::text AND record_json=$4 AND record_sha256=$5 AND ownership_evidence=$6::jsonb AND archive_reason=$7",
					values
				)
				if (same.rows.length !== 1)
					throw new InvoiceRetirementError("INVOICE_RETIREMENT_ARCHIVE_CONFLICT")
			}
		await verifyArchive(client, options.approvedSources!)
		for (const table of [
			"ar_credit_memos",
			"ar_payments",
			"ar_invoice_lines",
			"ar_invoices",
			"ap_invoice_lines",
			"ap_invoices",
		])
			if (!options.archiveOnly) await client.query(`DROP TABLE public.${table} RESTRICT`)
		if (
			options.archiveOnly &&
			(JSON.stringify((await collectSources(client)).sourceState) !==
				JSON.stringify(before.sourceState) ||
				JSON.stringify(await protectedConstraints(client, LEGACY_INVOICE_TABLES)) !==
					JSON.stringify(sourceConstraintsBefore))
		)
			throw new InvoiceRetirementError("INVOICE_RETIREMENT_LIVE_SOURCE_CHANGED")
		if (JSON.stringify(await fingerprints(client)) !== JSON.stringify(protectedBefore))
			throw new InvoiceRetirementError("INVOICE_RETIREMENT_CANONICAL_DATA_CHANGED")
		if (JSON.stringify(await protectedConstraints(client)) !== JSON.stringify(constraintsBefore))
			throw new InvoiceRetirementError("INVOICE_RETIREMENT_CANONICAL_CONSTRAINTS_CHANGED")
		if (!options.archiveOnly || archivedRows > 0)
			await client.query(
				"INSERT INTO public.audit_logs(company_id,user_id,action,module,entity_name,entity_id,activity,new_values) VALUES(NULL,NULL,'create','schema-maintenance','retired_accounting_records','legacy-invoice-models','Archived duplicate invoice models without posting transactions',$1::jsonb)",
				[
					JSON.stringify({
						status: options.archiveOnly ? "archive-awaiting-cutover" : "retired",
						sourceState: before.sourceState,
						financialRowsChanged: 0,
						taxOwnershipBackfilled: 0,
					}),
				]
			)
		await client.query("COMMIT")
		transaction = false
		return {
			status: options.archiveOnly ? "archived" : "retired",
			applied: true,
			archivedRows,
			sourceState: before.sourceState,
		}
	} catch (error) {
		if (transaction) await client.query("ROLLBACK").catch(() => undefined)
		throw error instanceof InvoiceRetirementError
			? error
			: new InvoiceRetirementError("INVOICE_RETIREMENT_FAILED")
	} finally {
		await client.end().catch(() => undefined)
	}
}
