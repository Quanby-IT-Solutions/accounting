import { readFileSync } from "node:fs"
import { resolve } from "node:path"
import { Pool } from "pg"

import { databaseConnectionOptions } from "@repo/db/client"
import { adaptInvoiceTableSql } from "@repo/db/invoice-schema"

const migration = resolve(
	__dirname,
	"../../../../../packages/db/src/migrations/20261103130000_transaction_document_archive.sql"
)
export const DOCUMENT_SCHEMA_COLUMNS: Record<string, [string, boolean]> = {
	id: ["uuid", false],
	company_id: ["text", false],
	invoice_id: ["int4", false],
	payment_id: ["int4", true],
	kind: ["text", false],
	event: ["text", false],
	document_number: ["text", false],
	storage_key: ["text", false],
	snapshot: ["jsonb", false],
	actor_id: ["text", true],
	status: ["text", false],
	attempts: ["int4", false],
	next_attempt_at: ["timestamptz", false],
	lease_token: ["uuid", true],
	lease_until: ["timestamptz", true],
	pdf_bytes: ["bytea", true],
	pdf_sha256: ["text", true],
	byte_size: ["int4", true],
	last_error_code: ["text", true],
	created_at: ["timestamptz", false],
	ready_at: ["timestamptz", true],
}
const constraints = [
	"transaction_documents_pkey",
	"transaction_documents_storage_key_key",
	"transaction_documents_kind_check",
	"transaction_documents_status_check",
	"transaction_documents_identity_check",
	"transaction_documents_attempts_check",
	"transaction_documents_pdf_check",
	"transaction_documents_ready_check",
]
const indexes = [
	"transaction_documents_invoice_idx",
	"transaction_documents_payment_kind_idx",
	"transaction_documents_pending_idx",
]
export function parseDocumentSchemaArguments(args: string[], databaseUrl?: string) {
	let apply = false,
		expected = "",
		configured = false
	for (let index = 0; index < args.length; index++) {
		if (args[index] === "--apply" && !apply) {
			apply = true
			continue
		}
		if (args[index] === "--inspect-configured" && !configured) {
			configured = true
			continue
		}
		if (args[index] === "--expected-database" && !expected && args[index + 1]) {
			expected = args[++index]!
			continue
		}
		throw new Error("DOCUMENT_SCHEMA_INVALID_ARGUMENTS")
	}
	if (configured) {
		if (apply || expected || !databaseUrl) throw new Error("DOCUMENT_SCHEMA_INSPECTION_ONLY")
		try {
			const url = new URL(databaseUrl)
			if (!["postgres:", "postgresql:"].includes(url.protocol)) throw new Error()
			expected = decodeURIComponent(url.pathname.slice(1))
		} catch {
			throw new Error("DOCUMENT_SCHEMA_EXPLICIT_DATABASE_REQUIRED")
		}
	}
	if (!/^[a-zA-Z0-9_-]{1,63}$/.test(expected) || !databaseUrl)
		throw new Error("DOCUMENT_SCHEMA_EXPLICIT_DATABASE_REQUIRED")
	return { apply, expected }
}

export async function inspectDocumentArchiveSchema(pool: Pick<Pool, "query">) {
	const columns = await pool.query(
		"SELECT column_name,udt_name,is_nullable FROM information_schema.columns WHERE table_schema='public' AND table_name='transaction_documents'"
	)
	const actual = new Map(columns.rows.map(row => [row.column_name, row]))
	const validColumns =
		actual.size === Object.keys(DOCUMENT_SCHEMA_COLUMNS).length &&
		Object.entries(DOCUMENT_SCHEMA_COLUMNS).every(([name, [type, nullable]]) => {
			const c = actual.get(name)
			return c?.udt_name === type && (c.is_nullable === "YES") === nullable
		})
	if (!validColumns)
		return { status: actual.size ? "incompatible" : "missing", validColumns: false }
	const known = await pool.query(
		"SELECT conname FROM pg_constraint WHERE conrelid=to_regclass('public.transaction_documents')"
	)
	const names = new Set(known.rows.map(row => row.conname))
	const knownIndexes = await pool.query(
		"SELECT c.relname,i.indisvalid,i.indisunique FROM pg_index i JOIN pg_class c ON c.oid=i.indexrelid WHERE i.indrelid=to_regclass('public.transaction_documents')"
	)
	const validIndexes = indexes.every(name =>
		knownIndexes.rows.some(
			row =>
				row.relname === name &&
				row.indisvalid &&
				(name !== "transaction_documents_payment_kind_idx" || row.indisunique)
		)
	)
	const guarded = await pool.query(
		"SELECT p.prosrc FROM pg_trigger t JOIN pg_proc p ON p.oid=t.tgfoid JOIN pg_namespace n ON n.oid=p.pronamespace WHERE t.tgrelid=to_regclass('public.transaction_documents') AND t.tgname='transaction_documents_immutable' AND t.tgenabled='O' AND t.tgtype=27 AND n.nspname='public' AND p.proname='protect_transaction_document_snapshot'"
	)
	const expectedBody = adaptInvoiceTableSql(readFileSync(migration, "utf8"))
		.match(
			/CREATE OR REPLACE FUNCTION public\.protect_transaction_document_snapshot\(\)[\s\S]*?AS \$guard\$([\s\S]*?)\$guard\$/
		)?.[1]
		?.trim()
	return {
		status:
			constraints.every(name => names.has(name)) &&
			validIndexes &&
			guarded.rows.length === 1 &&
			guarded.rows[0].prosrc.replace(/\r\n/g, "\n").trim() === expectedBody?.replace(/\r\n/g, "\n")
				? "compatible"
				: "incompatible",
		validColumns: true,
	}
}

export async function runDocumentArchiveSchemaCommand(
	args: string[],
	environment: Record<string, string | undefined>
) {
	const { apply, expected } = parseDocumentSchemaArguments(args, environment.DATABASE_URL)
	const pool = new Pool({
		...databaseConnectionOptions(environment.DATABASE_URL!, environment),
		max: 1,
		connectionTimeoutMillis: 5000,
		query_timeout: 15000,
	})
	let lost = false
	pool.on("error", () => {
		lost = true
	})
	try {
		const current = await pool.query("SELECT current_database() AS name")
		if (current.rows[0]?.name !== expected) throw new Error("DOCUMENT_SCHEMA_UNEXPECTED_DATABASE")
		const before = await inspectDocumentArchiveSchema(pool)
		if (apply) {
			if (before.status === "incompatible" && !before.validColumns)
				throw new Error("DOCUMENT_SCHEMA_INCOMPATIBLE")
			await pool.query(adaptInvoiceTableSql(readFileSync(migration, "utf8")))
		}
		const after = apply ? await inspectDocumentArchiveSchema(pool) : before
		if (lost) throw new Error("DOCUMENT_SCHEMA_CONNECTION_LOST")
		return { status: after.status, applied: apply }
	} finally {
		await pool.end()
	}
}
if (require.main === module)
	runDocumentArchiveSchemaCommand(process.argv.slice(2), process.env)
		.then(result => {
			console.log(JSON.stringify(result))
			if (result.status !== "compatible") process.exitCode = 1
		})
		.catch(() => {
			console.error(
				"Document archive schema command failed; check explicit database, privileges and schema compatibility."
			)
			process.exitCode = 1
		})
