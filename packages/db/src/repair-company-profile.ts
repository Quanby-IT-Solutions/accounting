import { readFileSync } from "node:fs"
import { pathToFileURL } from "node:url"
import { config } from "dotenv"
import pg from "pg"

import { databaseConnectionOptions } from "./connection-options.js"

export const COMPANY_PROFILE_REPAIR_SQL_URLS = [
	new URL("../src/migrations/20261026130000_company_cor_registration_fields.sql", import.meta.url),
	new URL("../src/migrations/20261026140000_company_cor_tax_details.sql", import.meta.url),
] as const

const LEGACY_COLUMNS = [
	"id",
	"legal_name",
	"trade_name",
	"tin",
	"branch_code",
	"business_address",
	"registered_email",
	"registered_phone",
] as const

const REQUIRED_COLUMNS = {
	tin_issuance_date: "date",
	registering_office: "text",
	taxpayer_type: "text",
	psic_code: "text",
	business_registration_category: "text",
	business_registration_date: "date",
	registered_tax_types: "jsonb",
} as const

const CATALOG_QUERY = `
	SELECT column_name, data_type
	FROM information_schema.columns
	WHERE table_schema = $1 AND table_name = $2
	ORDER BY ordinal_position
`

type RepairClient = Pick<pg.Client, "connect" | "query" | "end">
type CatalogColumn = { column_name: string; data_type: string }

export class CompanyProfileRepairError extends Error {
	constructor(public readonly code: string) {
		super(code)
		this.name = "CompanyProfileRepairError"
	}
}

async function inspectCompanyProfileColumns(client: RepairClient) {
	const { rows } = await client.query<CatalogColumn>(CATALOG_QUERY, ["public", "companies"])
	if (rows.length === 0) {
		throw new CompanyProfileRepairError("COMPANY_PROFILE_TABLE_MISSING_OR_INACCESSIBLE")
	}
	const columns = new Map(rows.map(column => [column.column_name, column.data_type]))
	if (LEGACY_COLUMNS.some(column => !columns.has(column))) {
		throw new CompanyProfileRepairError("COMPANY_PROFILE_LEGACY_COLUMNS_MISSING")
	}
	for (const [name, type] of Object.entries(REQUIRED_COLUMNS)) {
		if (columns.has(name) && columns.get(name) !== type) {
			throw new CompanyProfileRepairError("COMPANY_PROFILE_COLUMN_TYPE_INCOMPATIBLE")
		}
	}
	return Object.keys(REQUIRED_COLUMNS).filter(name => !columns.has(name))
}

/** Inspect schema metadata only; apply runs exactly the two additive COR migrations. */
export async function repairCompanyProfileSchema(client: RepairClient, apply = false) {
	let transactionStarted = false
	let failed = false
	try {
		await client.connect()
		const missingColumns = await inspectCompanyProfileColumns(client)
		if (!apply || missingColumns.length === 0) {
			return {
				status: apply ? "already-compatible" : "dry-run",
				table: "public.companies",
				missingColumns,
			}
		}

		await client.query("BEGIN")
		transactionStarted = true
		await client.query("SET LOCAL lock_timeout = '3s'")
		await client.query("SET LOCAL statement_timeout = '15s'")
		// The reviewed SQL uses an unqualified companies table. Bind it to public.
		await client.query("SET LOCAL search_path = pg_catalog, public")
		// ALTER TABLE needs this lock anyway. Recheck after acquiring it so concurrent
		// deployments cannot make decisions using stale pre-lock catalog metadata.
		await client.query("LOCK TABLE public.companies IN ACCESS EXCLUSIVE MODE")
		const addedColumns = await inspectCompanyProfileColumns(client)
		if (addedColumns.length > 0) {
			for (const migrationUrl of COMPANY_PROFILE_REPAIR_SQL_URLS) {
				await client.query(readFileSync(migrationUrl, "utf8"))
			}
			if ((await inspectCompanyProfileColumns(client)).length > 0) {
				throw new CompanyProfileRepairError("COMPANY_PROFILE_REPAIR_VERIFICATION_FAILED")
			}
		}
		await client.query("COMMIT")
		transactionStarted = false
		return addedColumns.length > 0
			? { status: "applied", table: "public.companies", addedColumns }
			: { status: "already-compatible", table: "public.companies", missingColumns: [] }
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

export function parseCompanyProfileRepairArgs(args: string[]) {
	if (args.length === 0) return { apply: false, help: false }
	if (args.length === 1 && args[0] === "--apply") return { apply: true, help: false }
	if (args.length === 1 && args[0] === "--help") return { apply: false, help: true }
	throw new CompanyProfileRepairError("INVALID_REPAIR_ARGUMENTS")
}

async function main() {
	const options = parseCompanyProfileRepairArgs(process.argv.slice(2))
	if (options.help) {
		console.log("Usage: pnpm --filter @repo/db repair:company-profile [--apply]")
		console.log("Default: inspect the seven COR columns without reading company records.")
		console.log(
			"--apply: add missing COR columns in one transaction; existing values are preserved."
		)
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
	if (!databaseUrl) throw new CompanyProfileRepairError("DATABASE_URL_REQUIRED")
	const client = new pg.Client({
		...databaseConnectionOptions(databaseUrl),
		connectionTimeoutMillis: 10_000,
		query_timeout: 20_000,
	})
	console.log(JSON.stringify(await repairCompanyProfileSchema(client, options.apply), null, 2))
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
	main().catch((error: unknown) => {
		const candidate =
			typeof error === "object" && error !== null && "code" in error ? error.code : null
		const code =
			typeof candidate === "string" && /^[A-Z0-9_]{1,80}$/.test(candidate)
				? candidate
				: "COMPANY_PROFILE_REPAIR_FAILED"
		console.error(`Company Profile schema repair failed (${code}).`)
		process.exitCode = 1
	})
}
