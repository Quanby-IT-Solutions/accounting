import { readFileSync } from "node:fs"
import { pathToFileURL } from "node:url"
import { config } from "dotenv"
import pg from "pg"

import { databaseConnectionOptions } from "./connection-options.js"

export const AUTH_REPAIR_SQL_URL = new URL(
	"../security/20261022-auth-two-factor.prepare.sql",
	import.meta.url
)

const LEGACY_COLUMNS = ["id", "secret", "backup_codes", "user_id"] as const
const REQUIRED_COLUMNS = {
	verified: "boolean",
	failed_verification_count: "integer",
	locked_until: "timestamp without time zone",
} as const

const CATALOG_QUERY = `
	SELECT column_name, data_type
	FROM information_schema.columns
	WHERE table_schema = $1 AND table_name = $2
	ORDER BY ordinal_position
`

export class AuthRepairError extends Error {
	constructor(public readonly code: string) {
		super(code)
		this.name = "AuthRepairError"
	}
}

type RepairClient = Pick<pg.Client, "connect" | "query" | "end">
type CatalogColumn = { column_name: string; data_type: string }

/** Inspect only the auth table; applying uses the separately reviewed additive SQL verbatim. */
export async function repairAuthSchema(client: RepairClient, apply = false) {
	let connected = false
	let failed = false
	try {
		await client.connect()
		connected = true
		const { rows } = await client.query<CatalogColumn>(CATALOG_QUERY, ["public", "two_factors"])
		if (rows.length === 0) throw new AuthRepairError("AUTH_TABLE_MISSING_OR_INACCESSIBLE")
		const columns = new Map(rows.map(column => [column.column_name, column.data_type]))
		if (LEGACY_COLUMNS.some(column => !columns.has(column))) {
			throw new AuthRepairError("AUTH_LEGACY_COLUMNS_MISSING")
		}
		for (const [name, type] of Object.entries(REQUIRED_COLUMNS)) {
			if (columns.has(name) && columns.get(name) !== type) {
				throw new AuthRepairError("AUTH_COLUMN_TYPE_INCOMPATIBLE")
			}
		}
		const missingColumns = Object.keys(REQUIRED_COLUMNS).filter(name => !columns.has(name))
		if (!apply || missingColumns.length === 0) {
			return {
				status: apply ? "already-compatible" : "dry-run",
				table: "public.two_factors",
				missingColumns,
			}
		}

		const repairSql = readFileSync(AUTH_REPAIR_SQL_URL, "utf8")
		await client.query("SELECT set_config('app.approve_auth_schema', 'true', false)")
		await client.query(repairSql)
		return { status: "applied", table: "public.two_factors", addedColumns: missingColumns }
	} catch (error) {
		failed = true
		if (connected) {
			try {
				await client.query("ROLLBACK")
			} catch {
				// Preserve the original failure; closing the connection also releases a failed transaction.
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

export function parseAuthRepairArgs(args: string[]) {
	if (args.length === 0) return { apply: false, help: false }
	if (args.length === 1 && args[0] === "--apply") return { apply: true, help: false }
	if (args.length === 1 && args[0] === "--help") return { apply: false, help: true }
	throw new AuthRepairError("INVALID_REPAIR_ARGUMENTS")
}

async function main() {
	const options = parseAuthRepairArgs(process.argv.slice(2))
	if (options.help) {
		console.log("Usage: pnpm --filter @repo/db repair:auth [--apply]")
		console.log("Default: inspect required auth columns without applying changes.")
		return
	}
	config({ quiet: true })
	const databaseUrl = process.env.DATABASE_URL
	if (!databaseUrl) throw new AuthRepairError("DATABASE_URL_REQUIRED")
	const client = new pg.Client({
		...databaseConnectionOptions(databaseUrl),
		connectionTimeoutMillis: 10_000,
		query_timeout: 20_000,
	})
	console.log(JSON.stringify(await repairAuthSchema(client, options.apply), null, 2))
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
	main().catch((error: unknown) => {
		const candidate =
			typeof error === "object" && error !== null && "code" in error ? error.code : null
		const code =
			typeof candidate === "string" && /^[A-Z0-9_]{1,80}$/.test(candidate)
				? candidate
				: "AUTH_REPAIR_FAILED"
		console.error(`Auth schema repair failed (${code}).`)
		process.exitCode = 1
	})
}
