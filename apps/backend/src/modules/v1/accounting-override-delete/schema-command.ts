import { ConflictException } from "@nestjs/common"
import { readFileSync } from "node:fs"
import { resolve } from "node:path"
import { sql, type SQL } from "drizzle-orm"
import { Client } from "pg"

import { databaseConnectionOptions } from "@repo/db/client"

import { inspectDocumentArchiveSchema } from "../../document-archive/schema-command"

export const OVERRIDE_DELETE_RETENTION_MIGRATION = resolve(
	__dirname,
	"../../../../../../packages/db/src/migrations/20261116160000_override_delete_archive_retention.sql"
)

type Executor = { execute: (query: SQL) => Promise<unknown> }
type ForeignKey = {
	name: string
	columns: string[]
	targetSchema: string
	targetTable: string
	targetColumns: string[]
	onDelete: string
	validated: boolean
}
type Query = (statement: string) => Promise<{ rows: Record<string, unknown>[] }>

const foreignKeyQuery = `SELECT c.conname AS name,
 ARRAY(SELECT a.attname::text FROM unnest(c.conkey) WITH ORDINALITY k(num,pos)
   JOIN pg_attribute a ON a.attrelid=c.conrelid AND a.attnum=k.num ORDER BY k.pos) AS columns,
 ns.nspname AS "targetSchema",target.relname AS "targetTable",
 ARRAY(SELECT a.attname::text FROM unnest(c.confkey) WITH ORDINALITY k(num,pos)
   JOIN pg_attribute a ON a.attrelid=c.confrelid AND a.attnum=k.num ORDER BY k.pos) AS "targetColumns",
 c.confdeltype AS "onDelete",c.convalidated AS validated
 FROM pg_constraint c JOIN pg_class target ON target.oid=c.confrelid
 JOIN pg_namespace ns ON ns.oid=target.relnamespace
 WHERE c.conrelid=to_regclass('public.transaction_documents') AND c.contype='f'
 ORDER BY c.conname`

function exactColumns(actual: string[], expected: string) {
	return actual.length === 1 && actual[0] === expected
}

async function inspect(query: Query) {
	const present = await query(
		"SELECT to_regclass('public.transaction_documents') IS NOT NULL AS present"
	)
	if (present.rows[0]?.present !== true)
		return { ready: false, incompatible: true, blockingSourceForeignKeys: [] as string[] }
	const keys = (await query(foreignKeyQuery)).rows as unknown as ForeignKey[]
	const expectedTarget = (key: ForeignKey, table: string | string[]) =>
		key.targetSchema === "public" &&
		(typeof table === "string" ? table === key.targetTable : table.includes(key.targetTable)) &&
		exactColumns(key.targetColumns, "id") &&
		key.onDelete === "r" &&
		key.validated === true
	const company = keys.some(
		key => exactColumns(key.columns, "company_id") && expectedTarget(key, "companies")
	)
	const sources = keys.filter(key =>
		key.columns.some(column => column === "invoice_id" || column === "payment_id")
	)
	const incompatible =
		!company ||
		sources.some(
			key =>
				!(
					(exactColumns(key.columns, "invoice_id") &&
						expectedTarget(key, ["sales_invoice", "sales_invoices"])) ||
					(exactColumns(key.columns, "payment_id") && expectedTarget(key, "sales_payments"))
				)
		)
	return {
		ready: !incompatible && sources.length === 0,
		incompatible,
		blockingSourceForeignKeys: sources.map(key => key.name),
	}
}

/** Catalog-only runtime readiness; never applies DDL or reads document contents. */
export function inspectOverrideDeleteRetentionSchema(client: Executor) {
	return inspect(async statement => {
		const result = await client.execute(sql.raw(statement))
		return { rows: (Array.isArray(result) ? result : (result as { rows?: [] }).rows) ?? [] }
	})
}

export async function requireOverrideDeleteRetentionSchema(client: Executor) {
	const state = await inspectOverrideDeleteRetentionSchema(client)
	if (!state.ready)
		throw new ConflictException(
			state.incompatible
				? "Override delete is unavailable: document archive retention schema requires administrator review. No records were deleted."
				: "Override delete requires the reviewed archive-retention migration. Run the accounting-override-delete schema command for the intended database, then preview again. No records were deleted."
		)
}

export function parseOverrideDeleteSchemaArguments(args: string[]) {
	if (args.length === 1 && args[0] === "--help") return { help: true as const }
	let apply = false
	let expectedDatabase: string | undefined
	for (let index = 0; index < args.length; index++) {
		if (args[index] === "--apply" && !apply) apply = true
		else if (args[index] === "--expected-database" && !expectedDatabase && args[index + 1])
			expectedDatabase = args[++index]
		else throw new Error("OVERRIDE_DELETE_SCHEMA_INVALID_ARGUMENTS")
	}
	if (!expectedDatabase || !/^[a-zA-Z0-9_-]{1,63}$/.test(expectedDatabase))
		throw new Error("OVERRIDE_DELETE_SCHEMA_EXPECTED_DATABASE_REQUIRED")
	return { help: false as const, apply, expectedDatabase }
}

/** Operator command only. The application must never invoke this apply path. */
export async function runOverrideDeleteSchemaCommand(
	args: string[],
	environment: Record<string, string | undefined>
) {
	const options = parseOverrideDeleteSchemaArguments(args)
	if (options.help)
		return { usage: "--expected-database DATABASE [--apply] (default: read-only inspection)" }
	if (!environment.DATABASE_URL) throw new Error("OVERRIDE_DELETE_SCHEMA_DATABASE_REQUIRED")
	const client = new Client({
		...databaseConnectionOptions(environment.DATABASE_URL, environment),
		connectionTimeoutMillis: 5000,
		query_timeout: 35000,
	})
	let connectionLost = false
	client.on("error", () => {
		connectionLost = true
	})
	let inTransaction = false
	try {
		await client.connect()
		await client.query(options.apply ? "BEGIN" : "BEGIN READ ONLY")
		inTransaction = true
		await client.query("SET LOCAL lock_timeout='5s'")
		await client.query("SET LOCAL statement_timeout='30s'")
		const current = await client.query("SELECT current_database() AS name")
		if (current.rows[0]?.name !== options.expectedDatabase)
			throw new Error("OVERRIDE_DELETE_SCHEMA_UNEXPECTED_DATABASE")
		const archive = await inspectDocumentArchiveSchema(client)
		if (archive.status !== "compatible")
			throw new Error("OVERRIDE_DELETE_ARCHIVE_SCHEMA_INCOMPATIBLE")
		const query: Query = statement => client.query(statement)
		const before = await inspect(query)
		if (before.incompatible) throw new Error("OVERRIDE_DELETE_ARCHIVE_SCHEMA_INCOMPATIBLE")
		const applied = options.apply && !before.ready
		if (applied) {
			// Keep the reviewed standalone SQL usable while retaining this command's
			// outer transaction until both compatibility checks have passed.
			const ddl = readFileSync(OVERRIDE_DELETE_RETENTION_MIGRATION, "utf8")
				.replace(/^BEGIN;\s*$/m, "")
				.replace(/^COMMIT;\s*$/m, "")
			await client.query(ddl)
		}
		const after = applied ? await inspect(query) : before
		if (
			applied &&
			((await inspectDocumentArchiveSchema(client)).status !== "compatible" || !after.ready)
		)
			throw new Error("OVERRIDE_DELETE_ARCHIVE_RETENTION_VERIFICATION_FAILED")
		if (connectionLost) throw new Error("OVERRIDE_DELETE_SCHEMA_CONNECTION_LOST")
		await client.query(options.apply ? "COMMIT" : "ROLLBACK")
		inTransaction = false
		return { status: after.ready ? "compatible" : "migration-required", applied }
	} catch (error) {
		if (inTransaction) await client.query("ROLLBACK").catch(() => {})
		throw error
	} finally {
		await client.end().catch(() => {})
	}
}

if (require.main === module)
	runOverrideDeleteSchemaCommand(process.argv.slice(2), process.env)
		.then(result => {
			console.log(JSON.stringify(result))
			if ("status" in result && result.status !== "compatible") process.exitCode = 1
		})
		.catch(() => {
			console.error(
				"Override-delete schema command failed; check explicit database, privileges and archive compatibility."
			)
			process.exitCode = 1
		})
