import { readFileSync } from "node:fs"
import { is } from "drizzle-orm"
import { getTableConfig, isPgEnum, PgTable } from "drizzle-orm/pg-core"

import { adaptInvoiceTableSql } from "./invoice-schema.js"
import * as schema from "./schema.js"

export interface ModuleSchemaClient {
	query(text: string, values?: unknown[]): Promise<{ rows: Record<string, unknown>[] }>
}

/** Explicit, reviewed upgrades only. Never run schema push or historical repairs here. */
export const MODULE_SCHEMA_MIGRATIONS = [
	"20261128120000_invoice_beneficiary_identity.sql",
	"20261128123000_invoice_statutory_discount_breakdown.sql",
	"20261128130000_statutory_benefit_classifications.sql",
	"20261128140000_invoice_offline_reference.sql",
	"20260828120000_add_adjustment_documents.sql",
	"20261128150000_bir_eis_submissions.sql",
	"20261129100000_chart_of_accounts_contra_asset.sql",
	"20261129110000_chart_of_accounts_contra_equity.sql",
	"20261130180000_adjustment_series_types.sql",
	"20261130181000_adjustment_serial_series.sql",
	"20261130180000_offline_serial_reconcile.sql",
	"20261212110000_ap_disbursement_controls.sql",
] as const

export type ModuleSchemaMigrationFailure = {
	migration: (typeof MODULE_SCHEMA_MIGRATIONS)[number]
	sqlState: string
}

function normalizedType(value: string) {
	return value
		.toLowerCase()
		.replace(/"/g, "")
		.replace(/\bpublic\./g, "")
		.replace(/character varying/g, "varchar")
		.replace(/\s+/g, "")
		.replace(/^serial$/, "integer")
		.replace(/^bigserial$/, "bigint")
		.replace(/^timestamp$/, "timestampwithouttimezone")
}

export const MODULE_SCHEMA_COLUMNS = Array.from(
	new Map(
		Object.values(schema)
			.filter(value => is(value, PgTable))
			.flatMap(table => {
				const config = getTableConfig(table)
				return config.columns.map(column => ({
					table: config.name,
					column: column.name,
					type: normalizedType(column.getSQLType() + "[]".repeat(column.dimensions ?? 0)),
					notNull: column.notNull,
				}))
			})
			.map(column => [`${column.table}.${column.column}`, column] as const)
	).values()
)

export const MODULE_SCHEMA_ENUMS = Object.values(schema).flatMap(value =>
	isPgEnum(value) ? [{ name: value.enumName, values: [...value.enumValues] }] : []
)

const requiredConstraints = [
	["sales_invoice", "sales_invoice_beneficiary_id_pair_valid"],
	["sales_invoice", "sales_invoice_statutory_discount_breakdown_array"],
	["sales_invoice", "sales_invoice_statutory_verification_object"],
	["sales_invoice", "sales_invoice_offline_reference_pair_valid"],
	["products_services", "products_services_statutory_classification_object"],
	["eis_submissions", "eis_submissions_event_unique"],
	["eis_submissions", "eis_submissions_lease_pair"],
	["eis_submissions", "eis_submissions_reconcile_id"],
	["eis_submissions", "eis_submissions_accepted_evidence"],
	["eis_submission_attempts", "eis_attempts_document_results_array"],
] as const

const requiredIndexes = [
	"adjustment_documents_source_unique",
	"adjustment_documents_company_document_no_uidx",
	"adjustment_documents_series_uidx",
	"adjustment_documents_company_issued_idx",
	"adjustment_documents_original_invoice_idx",
	"sales_invoice_company_offline_reference_unique",
	"eis_submissions_pending_idx",
	"eis_submissions_company_invoice_idx",
	"eis_submissions_submit_id_unique",
	"eis_attempts_start_unique",
	"eis_attempts_completion_unique",
	"eis_attempts_company_submission_idx",
	"reconciliation_items_treasury_transaction_idx",
] as const

const guards = [
	{
		table: "adjustment_documents",
		trigger: "adjustment_document_immutable",
		function: "prevent_adjustment_document_financial_change",
		migration: "20261130181000_adjustment_serial_series.sql",
		delimiter: "$$",
	},
	{
		table: "eis_submissions",
		trigger: "eis_submissions_immutable",
		function: "protect_eis_submission",
		migration: "20261128150000_bir_eis_submissions.sql",
		delimiter: "$guard$",
	},
	{
		table: "eis_submission_attempts",
		trigger: "eis_submission_attempts_append_only",
		function: "protect_eis_attempt",
		migration: "20261128150000_bir_eis_submissions.sql",
		delimiter: "$guard$",
	},
] as const

function migrationSql(name: (typeof MODULE_SCHEMA_MIGRATIONS)[number]) {
	return adaptInvoiceTableSql(
		readFileSync(new URL(`../src/migrations/${name}`, import.meta.url), "utf8")
	)
}

function guardBody(guard: (typeof guards)[number]) {
	const source = migrationSql(guard.migration)
	const start = source.indexOf(`FUNCTION ${guard.function}()`)
	const qualifiedStart = source.indexOf(`FUNCTION public.${guard.function}()`)
	const functionStart = Math.max(start, qualifiedStart)
	const bodyStart = source.indexOf(guard.delimiter, functionStart) + guard.delimiter.length
	const bodyEnd = source.indexOf(guard.delimiter, bodyStart)
	if (functionStart < 0 || bodyStart < guard.delimiter.length || bodyEnd < 0)
		throw new ModuleSchemaError("MODULE_SCHEMA_INVALID_REVIEWED_MIGRATION")
	return source.slice(bodyStart, bodyEnd).trim()
}

export class ModuleSchemaError extends Error {
	constructor(
		public readonly code: string,
		public readonly details?: unknown
	) {
		super(code)
	}
}

/** Catalog-only check for every current application table and column. No data is read. */
export async function inspectModuleSchema(client: ModuleSchemaClient) {
	const columns = await client.query(`
		SELECT c.relname AS table_name,a.attname AS column_name,
			pg_catalog.format_type(a.atttypid,a.atttypmod) AS sql_type,a.attnotnull AS not_null
		FROM pg_catalog.pg_attribute a
		JOIN pg_catalog.pg_class c ON c.oid=a.attrelid
		JOIN pg_catalog.pg_namespace n ON n.oid=c.relnamespace
		WHERE n.nspname='public' AND c.relkind IN ('r','p')
			AND a.attnum>0 AND NOT a.attisdropped
	`)
	const actual = new Map(columns.rows.map(row => [`${row.table_name}.${row.column_name}`, row]))
	const missingColumns: string[] = []
	const incompatibleColumns: string[] = []
	for (const expected of MODULE_SCHEMA_COLUMNS) {
		const key = `${expected.table}.${expected.column}`
		const row = actual.get(key)
		if (!row) missingColumns.push(key)
		else if (
			typeof row.sql_type !== "string" ||
			normalizedType(row.sql_type) !== expected.type ||
			row.not_null !== expected.notNull
		)
			incompatibleColumns.push(key)
	}
	const enums = await client.query(`
		SELECT t.typname AS enum_name,e.enumlabel AS enum_value
		FROM pg_catalog.pg_type t
		JOIN pg_catalog.pg_namespace n ON n.oid=t.typnamespace
		JOIN pg_catalog.pg_enum e ON e.enumtypid=t.oid WHERE n.nspname='public'
	`)
	const actualEnums = new Set(enums.rows.map(row => `${row.enum_name}.${row.enum_value}`))
	const missingEnumValues = MODULE_SCHEMA_ENUMS.flatMap(value =>
		value.values
			.filter(label => !actualEnums.has(`${value.name}.${label}`))
			.map(label => `${value.name}.${label}`)
	)
	const constraints = await client.query(`
		SELECT r.relname AS table_name,c.conname,c.convalidated
		FROM pg_catalog.pg_constraint c
		JOIN pg_catalog.pg_class r ON r.oid=c.conrelid
		JOIN pg_catalog.pg_namespace n ON n.oid=r.relnamespace WHERE n.nspname='public'
	`)
	const missingConstraints = requiredConstraints
		.filter(
			([table, name]) =>
				!constraints.rows.some(
					row => row.table_name === table && row.conname === name && row.convalidated === true
				)
		)
		.map(([table, name]) => `${table}.${name}`)
	const indexes = await client.query(`
		SELECT c.relname AS index_name,i.indisvalid,i.indisready
		FROM pg_catalog.pg_index i JOIN pg_catalog.pg_class c ON c.oid=i.indexrelid
		JOIN pg_catalog.pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname='public'
	`)
	const missingIndexes = requiredIndexes.filter(
		name =>
			!indexes.rows.some(
				row => row.index_name === name && row.indisvalid === true && row.indisready === true
			)
	)
	const triggers = await client.query(`
		SELECT c.relname AS table_name,t.tgname,t.tgtype,t.tgenabled,p.proname,p.prosrc
		FROM pg_catalog.pg_trigger t JOIN pg_catalog.pg_class c ON c.oid=t.tgrelid
		JOIN pg_catalog.pg_namespace n ON n.oid=c.relnamespace
		JOIN pg_catalog.pg_proc p ON p.oid=t.tgfoid
		WHERE n.nspname='public' AND NOT t.tgisinternal
	`)
	const missingGuards = guards
		.filter(
			guard =>
				!triggers.rows.some(
					row =>
						row.table_name === guard.table &&
						row.tgname === guard.trigger &&
						row.proname === guard.function &&
						row.tgtype === 27 &&
						["O", "A"].includes(String(row.tgenabled)) &&
						typeof row.prosrc === "string" &&
						row.prosrc.trim() === guardBody(guard)
				)
		)
		.map(guard => `${guard.table}.${guard.trigger}`)
	const sequence =
		await client.query(`SELECT CASE WHEN to_regclass('public.adjustment_documents') IS NOT NULL
		THEN pg_get_serial_sequence('public.adjustment_documents','id') END AS adjustment_sequence`)
	const missingSequences = sequence.rows[0]?.adjustment_sequence ? [] : ["adjustment_documents.id"]
	const ready = [
		missingColumns,
		incompatibleColumns,
		missingEnumValues,
		missingConstraints,
		missingIndexes,
		missingGuards,
		missingSequences,
	].every(items => items.length === 0)
	return {
		status: ready ? ("ready" as const) : ("migration_required" as const),
		checkedTables: new Set(MODULE_SCHEMA_COLUMNS.map(column => column.table)).size,
		checkedColumns: MODULE_SCHEMA_COLUMNS.length,
		missingColumns,
		incompatibleColumns,
		missingEnumValues,
		missingConstraints,
		missingIndexes,
		missingGuards,
		missingSequences,
	}
}

export function parseModuleSchemaArguments(args: string[]) {
	let apply = false
	let help = false
	let expectedDatabase: string | undefined
	for (let index = 0; index < args.length; index++) {
		if (args[index] === "--apply" && !apply) apply = true
		else if (args[index] === "--help" && !help) help = true
		else if (
			args[index] === "--expected-database" &&
			!expectedDatabase &&
			args[index + 1] &&
			!args[index + 1]!.startsWith("--")
		)
			expectedDatabase = args[++index]
		else throw new ModuleSchemaError("MODULE_SCHEMA_INVALID_ARGUMENTS")
	}
	return { apply, help, expectedDatabase }
}

export async function runModuleSchemaCommand(
	client: ModuleSchemaClient,
	options: { apply: boolean; expectedDatabase: string }
) {
	const identity = await client.query("SELECT current_database() AS database")
	if (identity.rows[0]?.database !== options.expectedDatabase)
		throw new ModuleSchemaError("MODULE_SCHEMA_WRONG_DATABASE")
	const migrationFailures: ModuleSchemaMigrationFailure[] = []
	if (!options.apply)
		return { ...(await inspectModuleSchema(client)), applied: [] as string[], migrationFailures }
	const lock = await client.query("SELECT pg_try_advisory_lock(719304689) AS acquired")
	if (lock.rows[0]?.acquired !== true)
		throw new ModuleSchemaError("MODULE_SCHEMA_UPGRADE_IN_PROGRESS")
	const applied: string[] = []
	try {
		const initial = await inspectModuleSchema(client)
		if (initial.status === "ready") return { ...initial, applied, migrationFailures }
		// Existing installations only. Never invent a fresh company, accounts or opening data.
		const baseTables = [
			"companies",
			"users",
			"branches",
			"pos_terminals",
			"sales_invoice",
			"sales_invoice_line",
			"products_services",
		]
		const actualTables = await client.query(
			"SELECT tablename FROM pg_catalog.pg_tables WHERE schemaname='public'"
		)
		if (baseTables.some(table => !actualTables.rows.some(row => row.tablename === table)))
			throw new ModuleSchemaError("MODULE_SCHEMA_BASE_SETUP_REQUIRED", initial)
		await client.query("SET search_path TO public,pg_catalog")
		// Invoice additions are independent of adjustment/EIS storage. Keep each
		// reviewed file atomic, but do not let one older module block the others.
		for (const name of MODULE_SCHEMA_MIGRATIONS) {
			await client.query("BEGIN")
			try {
				await client.query("SET LOCAL lock_timeout='5s'")
				await client.query("SET LOCAL statement_timeout='60s'")
				// This reviewed file has an outer transaction; keep one transaction per migration.
				let source = migrationSql(name)
				if (name === "20261128150000_bir_eis_submissions.sql")
					source = source.replace(/^BEGIN;\r?\n/m, "").replace(/\r?\nCOMMIT;\s*$/, "")
				await client.query(source)
				await client.query("COMMIT")
				applied.push(name)
			} catch (error) {
				await client.query("ROLLBACK")
				migrationFailures.push({
					migration: name,
					sqlState:
						typeof error === "object" &&
						error !== null &&
						"code" in error &&
						/^[0-9A-Z]{5}$/.test(String(error.code))
							? String(error.code)
							: "UNKNOWN",
				})
			}
		}
		const inspected = await inspectModuleSchema(client)
		return {
			...inspected,
			status: migrationFailures.length ? ("migration_required" as const) : inspected.status,
			applied,
			migrationFailures,
		}
	} finally {
		await client.query("SELECT pg_advisory_unlock(719304689)")
	}
}
