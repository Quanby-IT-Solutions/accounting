import { pathToFileURL } from "node:url"
import { config } from "dotenv"
import pg from "pg"

import { databaseConnectionOptions } from "./connection-options.js"

// Fingerprint of the retired generated placeholder, never a display/default address.
const LEGACY_ADDRESS_SHA256 = "f653184a42eb3691f99f9dd6e9141aa0be95bda1c7b9494b787418146ac1782a"

// Identifiers, paths and replacement expressions are fixed here, never accepted from arguments.
const TARGETS = [
	{ table: "companies", field: "business_address", replacement: "''" },
	{ table: "companies", field: "pos_supplier_address", replacement: "NULL" },
	{ table: "system_provider_profile", field: "pos_supplier_address", replacement: "''" },
	{ table: "branches", field: "address", replacement: "''" },
	{ table: "receipt_templates", field: "seller_address", replacement: "NULL" },
	{ table: "bir_form_records", field: "form_data", path: "{registeredAddress}" },
	{ table: "bir_form_records", field: "form_data", path: "{taxpayer,registeredAddress}" },
] as const

type Target = (typeof TARGETS)[number]
type RepairClient = Pick<pg.Client, "connect" | "query" | "end">
type Counts = Record<string, number>

const CREATE_BACKUPS_SQL = `
	CREATE TABLE IF NOT EXISTS public.legacy_address_cleanup_backups (
		table_name text NOT NULL,
		row_id text NOT NULL,
		field_name text NOT NULL,
		original_address text NOT NULL,
		cleaned_at timestamptz NOT NULL DEFAULT now(),
		PRIMARY KEY (table_name, row_id, field_name)
	);
	ALTER TABLE public.legacy_address_cleanup_backups ENABLE ROW LEVEL SECURITY;
`

export class LegacyAddressRepairError extends Error {
	constructor(public readonly code: string) {
		super(code)
		this.name = "LegacyAddressRepairError"
	}
}

function fieldName(target: Target) {
	return "path" in target
		? `${target.field}.${target.path.slice(1, -1).replaceAll(",", ".")}`
		: target.field
}

function targetKey(target: Target) {
	return `${target.table}.${fieldName(target)}`
}

function addressExpression(target: Target, alias: string) {
	return "path" in target
		? `${alias}.${target.field} #>> '${target.path}'`
		: `${alias}.${target.field}`
}

function matchPredicate(target: Target, alias: string) {
	return (
		`encode(sha256(convert_to(lower(btrim(${addressExpression(target, alias)})), 'UTF8')), 'hex') = $1${ 
		"path" in target ? ` AND ${alias}.status = 'draft' AND ${alias}.filed_at IS NULL` : ""}`
	)
}

function updateSql(target: Target) {
	const replacement =
		"path" in target
			? `jsonb_set(target.${target.field}, '${target.path}', '""'::jsonb, false)`
			: target.replacement
	return `
		WITH candidates AS MATERIALIZED (
			SELECT record.id AS id, record.id::text AS row_id,
				${addressExpression(target, "record")} AS original_address
			FROM public.${target.table} record
			WHERE ${matchPredicate(target, "record")}
			FOR UPDATE OF record
		), preserved AS (
			INSERT INTO public.legacy_address_cleanup_backups
				(table_name, row_id, field_name, original_address)
			SELECT $2::text, row_id, $3::text, original_address FROM candidates
			ON CONFLICT (table_name, row_id, field_name) DO NOTHING
			RETURNING row_id
		), updated AS (
			UPDATE public.${target.table} target
			SET ${target.field} = ${replacement}, updated_at = now()
			FROM candidates
			WHERE target.id = candidates.id
				AND (
					EXISTS (SELECT 1 FROM preserved WHERE preserved.row_id = candidates.row_id)
					OR EXISTS (
						SELECT 1 FROM public.legacy_address_cleanup_backups backup
						WHERE backup.table_name = $2 AND backup.row_id = candidates.row_id
							AND backup.field_name = $3
					)
				)
			RETURNING target.id
		)
		SELECT count(*)::integer AS count FROM updated
	`
}

function readCount(rows: Array<{ count: unknown }>) {
	const value = rows[0]?.count
	if (
		(typeof value !== "number" && (typeof value !== "string" || !/^\d+$/.test(value))) ||
		!Number.isSafeInteger(Number(value)) ||
		Number(value) < 0
	) {
		throw new LegacyAddressRepairError("LEGACY_ADDRESS_REPAIR_INVALID_COUNT")
	}
	return Number(value)
}

async function countMatches(client: RepairClient) {
	const matches: Counts = {}
	for (const target of TARGETS) {
		const result = await client.query<{ count: unknown }>(
			`SELECT count(*)::integer AS count FROM public.${target.table} record
			 WHERE ${matchPredicate(target, "record")}`,
			[LEGACY_ADDRESS_SHA256]
		)
		matches[targetKey(target)] = readCount(result.rows)
	}
	return matches
}

async function countHistoricalForms(client: RepairClient) {
	const result = await client.query<{ count: unknown }>(
		`SELECT count(*)::integer AS count FROM public.bir_form_records record
		 WHERE (record.status <> 'draft' OR record.filed_at IS NOT NULL)
		 AND (
			encode(sha256(convert_to(lower(btrim(record.form_data #>> '{registeredAddress}')), 'UTF8')), 'hex') = $1
			OR encode(sha256(convert_to(lower(btrim(record.form_data #>> '{taxpayer,registeredAddress}')), 'UTF8')), 'hex') = $1
		 )`,
		[LEGACY_ADDRESS_SHA256]
	)
	return readCount(result.rows)
}

/** Count the retired demo address; explicit apply backs up and clears only the fixed fields. */
export async function repairLegacyAddresses(client: RepairClient, apply = false) {
	let transactionStarted = false
	let failed = false
	try {
		await client.connect()
		if (!apply) {
			return {
				status: "dry-run",
				matches: await countMatches(client),
				historicalForms: await countHistoricalForms(client),
			}
		}

		await client.query("BEGIN")
		transactionStarted = true
		await client.query("SET LOCAL lock_timeout = '3s'")
		await client.query("SET LOCAL statement_timeout = '15s'")
		await client.query("SET LOCAL search_path = pg_catalog, public")
		await client.query(CREATE_BACKUPS_SQL)
		const updated: Counts = {}
		for (const target of TARGETS) {
			const result = await client.query<{ count: unknown }>(updateSql(target), [
				LEGACY_ADDRESS_SHA256,
				`public.${target.table}`,
				fieldName(target),
			])
			updated[targetKey(target)] = readCount(result.rows)
		}
		const remaining = await countMatches(client)
		if (Object.values(remaining).some(count => count !== 0)) {
			throw new LegacyAddressRepairError("LEGACY_ADDRESS_REPAIR_VERIFICATION_FAILED")
		}
		const historicalForms = await countHistoricalForms(client)
		await client.query("COMMIT")
		transactionStarted = false
		return {
			status: Object.values(updated).some(count => count > 0) ? "applied" : "already-clean",
			updated,
			remaining,
			historicalForms,
		}
	} catch (error) {
		failed = true
		if (transactionStarted) {
			try {
				await client.query("ROLLBACK")
			} catch {
				// Preserve the original error; closing also releases a failed transaction.
			}
		}
		throw error
	} finally {
		try {
			await client.end()
		} catch (error) {
			if (!failed) throw error
		}
	}
}

export function parseLegacyAddressRepairArgs(args: string[]) {
	if (args.length === 0) return { apply: false, help: false }
	if (args.length === 1 && args[0] === "--apply") return { apply: true, help: false }
	if (args.length === 1 && args[0] === "--help") return { apply: false, help: true }
	throw new LegacyAddressRepairError("INVALID_REPAIR_ARGUMENTS")
}

async function main() {
	const options = parseLegacyAddressRepairArgs(process.argv.slice(2))
	if (options.help) {
		console.log("Usage: pnpm --filter @repo/db repair:addresses [--apply]")
		console.log("Default: count exact retired demo address matches without changing records.")
		console.log("--apply: back up matching address fields and clear them in one transaction.")
		console.log(
			"Only draft, unfiled BIR forms are changed; historicalForms counts preserved forms."
		)
		console.log("Output contains counts only. Issued documents and audit evidence are preserved.")
		console.log(
			"Uses DATABASE_URL and existing TLS settings; DOTENV_CONFIG_PATH may select an env file."
		)
		return
	}
	config({
		quiet: true,
		...(process.env.DOTENV_CONFIG_PATH ? { path: process.env.DOTENV_CONFIG_PATH } : {}),
	})
	const databaseUrl = process.env.DATABASE_URL
	if (!databaseUrl) throw new LegacyAddressRepairError("DATABASE_URL_REQUIRED")
	const client = new pg.Client({
		...databaseConnectionOptions(databaseUrl),
		connectionTimeoutMillis: 10_000,
		query_timeout: 20_000,
	})
	console.log(JSON.stringify(await repairLegacyAddresses(client, options.apply), null, 2))
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
	main().catch((error: unknown) => {
		const code =
			error instanceof LegacyAddressRepairError ? error.code : "LEGACY_ADDRESS_REPAIR_FAILED"
		console.error(`Legacy address repair failed (${code}).`)
		process.exitCode = 1
	})
}
