import { readFileSync } from "node:fs"
import type pg from "pg"

import { adaptInvoiceTableSql } from "./invoice-schema.js"

export const HISTORICAL_MIGRATION_URL = new URL(
	"../src/migrations/20261105140000_historical_transaction_capture.sql",
	import.meta.url
)

const requiredColumns = {
	sales_invoice: {
		record_origin: ["text", false, "'system_issued'::text"],
		source_reference: ["text", true, null],
		source_customer_name: ["text", true, null],
		source_customer_tin: ["text", true, null],
		source_customer_address: ["text", true, null],
		evidence_type: ["text", true, null],
		historical_facts_confirmed: ["bool", false, "false"],
		historical_receivable_confirmed: ["bool", false, "false"],
		document_number_key: ["text", true, null],
	},
	purchase_invoice: {
		historical_record: ["bool", false, "false"],
		historical_buyer_vat_registration_type: ["business_tax_regime", true, null],
		historical_facts_confirmed: ["bool", false, "false"],
		historical_payable_confirmed: ["bool", false, "false"],
	},
} as const

type QueryClient = Pick<pg.Client, "query">
type CommandClient = Pick<pg.Client, "connect" | "query" | "end">
type Column = {
	table_name: string
	column_name: string
	udt_name: string
	udt_schema: string
	is_nullable: string
	column_default: string | null
}

export class HistoricalSchemaError extends Error {
	constructor(public readonly code: string) {
		super(code)
		this.name = "HistoricalSchemaError"
	}
}

/** Fresh bootstrap needs this immutable function before its expression index. Returns SQL only. */
export function historicalDocumentNumberFunctionSql() {
	const statement = readFileSync(HISTORICAL_MIGRATION_URL, "utf8").match(
		/^CREATE OR REPLACE FUNCTION accounting_document_number_key\(value text\) RETURNS text\s+LANGUAGE sql IMMUTABLE PARALLEL SAFE AS \$\$[\s\S]*?\$\$;/m
	)?.[0]
	if (!statement) throw new HistoricalSchemaError("HISTORICAL_SCHEMA_MIGRATION_INVALID")
	return statement
}

export function parseHistoricalSchemaArguments(args: string[]) {
	let apply = false
	let expectedDatabase: string | undefined
	if (args.length === 1 && args[0] === "--help") return { help: true as const }
	for (let index = 0; index < args.length; index++) {
		if (args[index] === "--apply" && !apply) apply = true
		else if (args[index] === "--expected-database" && !expectedDatabase && args[index + 1])
			expectedDatabase = args[++index]
		else throw new HistoricalSchemaError("HISTORICAL_SCHEMA_INVALID_ARGUMENTS")
	}
	if (
		(expectedDatabase !== undefined && !/^[a-zA-Z0-9_-]{1,63}$/.test(expectedDatabase)) ||
		(apply && !expectedDatabase)
	)
		throw new HistoricalSchemaError("HISTORICAL_SCHEMA_EXPECTED_DATABASE_REQUIRED")
	return { help: false as const, apply, expectedDatabase }
}

function migrationBodies() {
	const migration = adaptInvoiceTableSql(readFileSync(HISTORICAL_MIGRATION_URL, "utf8"))
	const keyBody = migration.match(
		/FUNCTION accounting_document_number_key\(value text\)[\s\S]*?AS \$\$([\s\S]*?)\$\$/
	)?.[1]
	const guardBody = migration.match(
		/FUNCTION (?:public\.)?protect_sales_document_number\(\)[\s\S]*?AS \$\$([\s\S]*?)\$\$/
	)?.[1]
	if (!keyBody || !guardBody) throw new HistoricalSchemaError("HISTORICAL_SCHEMA_MIGRATION_INVALID")
	return { migration, keyBody: keyBody.trim(), guardBody: guardBody.trim() }
}

/** Catalog-only inspection. Never reads business records or repairs the database. */
export async function inspectHistoricalSchema(client: QueryClient) {
	const missing: string[] = []
	const incompatible: string[] = []
	const stale: string[] = []
	const columns = await client.query<Column>(`
		SELECT table_name,column_name,udt_name,udt_schema,is_nullable,column_default
		FROM information_schema.columns
		WHERE table_schema='public' AND table_name IN ('sales_invoice','purchase_invoice')
	`)
	const actual = new Map(columns.rows.map(row => [`${row.table_name}.${row.column_name}`, row]))
	for (const [table, names] of Object.entries(requiredColumns)) {
		if (!columns.rows.some(row => row.table_name === table))
			incompatible.push(`prerequisite:public.${table}`)
		for (const [name, [type, nullable, defaultValue]] of Object.entries(names)) {
			const key = `${table}.${name}`
			const column = actual.get(key)
			if (!column) missing.push(key)
			else if (
				column.udt_name !== type ||
				column.udt_schema !== (type === "business_tax_regime" ? "public" : "pg_catalog") ||
				(column.is_nullable === "YES") !== nullable ||
				column.column_default !== defaultValue
			)
				incompatible.push(key)
		}
	}
	for (const name of ["id", "company_id", "document_type", "invoice_no", "receipt_no"])
		if (!actual.has(`sales_invoice.${name}`))
			incompatible.push(`prerequisite:sales_invoice.${name}`)
	const enumRows = await client.query<{ enumlabel: string }>(`
		SELECT e.enumlabel FROM pg_enum e JOIN pg_type t ON t.oid=e.enumtypid
		JOIN pg_namespace n ON n.oid=t.typnamespace
		WHERE n.nspname='public' AND t.typname='business_tax_regime'
	`)
	if (
		!["vat", "non_vat", "unconfigured"].every(label =>
			enumRows.rows.some(e => e.enumlabel === label)
		)
	)
		incompatible.push("prerequisite:public.business_tax_regime")
	const indexes = await client.query<{
		name: string
		table_name: string
		table_schema: string
		indisunique: boolean
		indisvalid: boolean
		indisready: boolean
		indnkeyatts: number
		indnatts: number
		amname: string
		columns: Array<string | null>
		expression: string | null
		predicate: string | null
	}>(`
		SELECT c.relname AS name,t.relname AS table_name,tn.nspname AS table_schema,
		 i.indisunique,i.indisvalid,i.indisready,i.indnkeyatts,i.indnatts,am.amname,
		 ARRAY(SELECT a.attname::text FROM unnest(i.indkey) WITH ORDINALITY k(attnum,pos)
		 LEFT JOIN pg_attribute a ON a.attrelid=i.indrelid AND a.attnum=k.attnum ORDER BY k.pos) AS columns,
		 pg_get_expr(i.indexprs,i.indrelid) AS expression,pg_get_expr(i.indpred,i.indrelid) AS predicate
		FROM pg_index i JOIN pg_class c ON c.oid=i.indexrelid
		JOIN pg_namespace n ON n.oid=c.relnamespace JOIN pg_class t ON t.oid=i.indrelid
		JOIN pg_namespace tn ON tn.oid=t.relnamespace JOIN pg_am am ON am.oid=c.relam
		WHERE n.nspname='public' AND c.relname IN ('sales_document_number_key_idx','sales_legacy_document_lookup_idx')
	`)
	for (const [name, expectedColumns, unique, expression] of [
		[
			"sales_document_number_key_idx",
			["company_id", "document_type", "document_number_key"],
			true,
			null,
		],
		[
			"sales_legacy_document_lookup_idx",
			["company_id", null],
			false,
			"accounting_document_number_key(coalesce(nullif(btrim(invoice_no),''),receipt_no))",
		],
	] as const) {
		const index = indexes.rows.find(row => row.name === name)
		if (!index) missing.push(`index:${name}`)
		else if (
			index.table_name !== "sales_invoice" ||
			index.table_schema !== "public" ||
			!index.indisvalid ||
			!index.indisready ||
			index.indisunique !== unique ||
			index.amname !== "btree" ||
			index.indnkeyatts !== expectedColumns.length ||
			index.indnatts !== expectedColumns.length ||
			JSON.stringify(index.columns) !== JSON.stringify(expectedColumns) ||
			index.predicate !== null ||
			(index.expression
				?.replaceAll("::text", "")
				.replaceAll("public.", "")
				.replace(/\s/g, "")
				.toLowerCase() ?? null) !== expression
		)
			incompatible.push(`index:${name}`)
	}
	const expected = migrationBodies()
	const functions = await client.query<{
		proname: string
		args: string
		prosrc: string
		result: string
		lanname: string
		provolatile: string
		proparallel: string
		prosecdef: boolean
	}>(`
		SELECT p.proname,oidvectortypes(p.proargtypes) AS args,p.prosrc,
		 pg_get_function_result(p.oid) AS result,l.lanname,p.provolatile,p.proparallel,p.prosecdef
		FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace
		JOIN pg_language l ON l.oid=p.prolang
		WHERE n.nspname='public' AND p.proname IN ('accounting_document_number_key','protect_sales_document_number')
	`)
	for (const [name, args, body, result, language, volatility, parallel] of [
		["accounting_document_number_key", "text", expected.keyBody, "text", "sql", "i", "s"],
		["protect_sales_document_number", "", expected.guardBody, "trigger", "plpgsql", "v", "u"],
	]) {
		const fn = functions.rows.find(row => row.proname === name && row.args === args)
		if (!fn) missing.push(`function:${name}`)
		else if (
			fn.prosrc.trim() !== body ||
			fn.result !== result ||
			fn.lanname !== language ||
			fn.provolatile !== volatility ||
			fn.proparallel !== parallel ||
			fn.prosecdef
		)
			stale.push(`function:${name}`)
	}
	// Replacing an immutable function does not recompute expression-index keys.
	// Existing keys may therefore reflect the stale implementation even when the
	// index definition is identical. Require separately reviewed index maintenance.
	if (
		stale.includes("function:accounting_document_number_key") &&
		indexes.rows.some(index => index.name === "sales_legacy_document_lookup_idx")
	)
		incompatible.push("dependency:stale_number_function_with_existing_lookup_index")
	const triggers = await client.query<{
		tgenabled: string
		tgtype: number
		function_name: string
		function_schema: string
		args: string
		columns: string[]
		qual: string | null
	}>(`
		SELECT t.tgenabled,t.tgtype,p.proname AS function_name,n.nspname AS function_schema,
		 oidvectortypes(p.proargtypes) AS args,
		 ARRAY(SELECT a.attname::text FROM unnest(t.tgattr) k(attnum)
		 JOIN pg_attribute a ON a.attrelid=t.tgrelid AND a.attnum=k.attnum ORDER BY a.attname) AS columns,
		 pg_get_expr(t.tgqual,t.tgrelid) AS qual
		FROM pg_trigger t JOIN pg_proc p ON p.oid=t.tgfoid JOIN pg_namespace n ON n.oid=p.pronamespace
		WHERE t.tgrelid=to_regclass('public.sales_invoice') AND t.tgname='sales_document_number_guard' AND NOT t.tgisinternal
	`)
	const trigger = triggers.rows[0]
	if (!trigger) missing.push("trigger:sales_document_number_guard")
	else if (
		trigger.tgenabled !== "O" ||
		trigger.tgtype !== 23 ||
		trigger.function_name !== "protect_sales_document_number" ||
		trigger.function_schema !== "public" ||
		trigger.args !== "" ||
		trigger.qual !== null ||
		JSON.stringify(trigger.columns) !==
			JSON.stringify(["company_id", "document_type", "invoice_no", "receipt_no"])
	)
		stale.push("trigger:sales_document_number_guard")
	return {
		status: incompatible.length
			? ("incompatible" as const)
			: missing.length || stale.length
				? ("missing" as const)
				: ("ready" as const),
		missing,
		incompatible,
		stale,
	}
}

/** Applies only the reviewed historical migration; callers must provide an owned connection. */
export async function runHistoricalSchemaCommand(
	client: CommandClient,
	options: { apply?: boolean; expectedDatabase?: string } = {}
) {
	if (options.apply && !options.expectedDatabase)
		throw new HistoricalSchemaError("HISTORICAL_SCHEMA_EXPECTED_DATABASE_REQUIRED")
	let transaction = false
	try {
		await client.connect()
		const current = await client.query<{ name: string }>("SELECT current_database() AS name")
		if (options.expectedDatabase && current.rows[0]?.name !== options.expectedDatabase)
			throw new HistoricalSchemaError("HISTORICAL_SCHEMA_UNEXPECTED_DATABASE")
		if (options.apply) {
			await client.query("BEGIN")
			transaction = true
			await client.query("SET LOCAL lock_timeout = '3s'")
			await client.query("SET LOCAL statement_timeout = '30s'")
			await client.query("SET LOCAL search_path = public, pg_catalog")
			await client.query("SELECT pg_advisory_xact_lock(hashtextextended($1,0))", [
				"accounting:20261105140000_historical_transaction_capture",
			])
			await client.query(
				"LOCK TABLE public.sales_invoice, public.purchase_invoice IN ACCESS EXCLUSIVE MODE"
			)
		}
		const before = await inspectHistoricalSchema(client)
		let applied = false
		if (options.apply && before.status !== "ready") {
			if (
				before.incompatible.includes("dependency:stale_number_function_with_existing_lookup_index")
			)
				throw new HistoricalSchemaError("HISTORICAL_SCHEMA_STALE_NUMBER_FUNCTION_WITH_INDEX")
			if (before.incompatible.length)
				throw new HistoricalSchemaError("HISTORICAL_SCHEMA_INCOMPATIBLE")
			await client.query(migrationBodies().migration)
			applied = true
		}
		const after = applied ? await inspectHistoricalSchema(client) : before
		if (options.apply && after.status !== "ready")
			throw new HistoricalSchemaError("HISTORICAL_SCHEMA_VERIFICATION_FAILED")
		if (transaction) {
			await client.query("COMMIT")
			transaction = false
		}
		return { ...after, applied }
	} catch (error) {
		if (transaction) await client.query("ROLLBACK").catch(() => undefined)
		throw error instanceof HistoricalSchemaError
			? error
			: new HistoricalSchemaError("HISTORICAL_SCHEMA_COMMAND_FAILED")
	} finally {
		await client.end()
	}
}
