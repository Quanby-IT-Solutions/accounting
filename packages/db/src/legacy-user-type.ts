import { readFileSync } from "node:fs"
import type pg from "pg"

export const LEGACY_USER_TYPE_MIGRATION_URL = new URL(
	"../src/migrations/20261106090000_retire_legacy_user_type.sql",
	import.meta.url
)

type Environment = Record<string, string | undefined>
type QueryClient = Pick<pg.Client, "query">
type CommandClient = Pick<pg.Client, "connect" | "query" | "end">

export class LegacyUserTypeError extends Error {
	constructor(public readonly code: string) {
		super(code)
		this.name = "LegacyUserTypeError"
	}
}

export async function inspectLegacyUserType(client: QueryClient) {
	const result = await client.query<{ legacyColumn: boolean; legacyEnum: boolean }>(`
		SELECT EXISTS (
			SELECT 1 FROM pg_catalog.pg_attribute
			WHERE attrelid = to_regclass('public.users') AND attname = 'user_type'
				AND NOT attisdropped
		) AS "legacyColumn", to_regtype('public.user_type') IS NOT NULL AS "legacyEnum"
	`)
	const state = result.rows[0]
	if (!state || typeof state.legacyColumn !== "boolean" || typeof state.legacyEnum !== "boolean")
		throw new LegacyUserTypeError("USER_TYPE_RETIREMENT_CATALOG_INVALID")
	return { status: state.legacyColumn || state.legacyEnum ? "pending" : "ready", ...state } as const
}

/** Stop the generic push path before its legacy normalizers or unguarded DDL. */
export async function assertLegacyUserTypePushReady(client: QueryClient) {
	const state = await inspectLegacyUserType(client)
	if (state.status !== "ready")
		throw new LegacyUserTypeError("USER_TYPE_RETIREMENT_REQUIRED_BEFORE_SCHEMA_PUSH")
}

export function parseLegacyUserTypeArguments(args: string[]) {
	let apply = false
	let expectedDatabase: string | undefined
	if (args.length === 1 && args[0] === "--help") return { help: true as const }
	for (let index = 0; index < args.length; index++) {
		if (args[index] === "--apply" && !apply) apply = true
		else if (args[index] === "--expected-database" && !expectedDatabase && args[index + 1])
			expectedDatabase = args[++index]
		else throw new LegacyUserTypeError("USER_TYPE_RETIREMENT_INVALID_ARGUMENTS")
	}
	if (
		(expectedDatabase !== undefined && !/^[a-zA-Z0-9_-]{1,63}$/.test(expectedDatabase)) ||
		(apply && !expectedDatabase)
	)
		throw new LegacyUserTypeError("USER_TYPE_RETIREMENT_EXPECTED_DATABASE_REQUIRED")
	return { help: false as const, apply, expectedDatabase }
}

export async function runLegacyUserTypeRetirement(
	client: CommandClient,
	options: { apply: boolean; expectedDatabase?: string },
	environment: Environment
) {
	if (options.apply && !options.expectedDatabase)
		throw new LegacyUserTypeError("USER_TYPE_RETIREMENT_EXPECTED_DATABASE_REQUIRED")
	if (options.apply && environment.REMOVE_LEGACY_USER_TYPE !== "1")
		throw new LegacyUserTypeError("USER_TYPE_RETIREMENT_REQUIRES_ROLE_ONLY_DEPLOYMENT")
	let transaction = false
	try {
		await client.connect()
		const identity = await client.query<{ database: string }>(
			"SELECT current_database() AS database"
		)
		if (options.expectedDatabase && identity.rows[0]?.database !== options.expectedDatabase)
			throw new LegacyUserTypeError("USER_TYPE_RETIREMENT_TARGET_MISMATCH")
		const state = await inspectLegacyUserType(client)
		if (!options.apply || state.status === "ready") return state
		await client.query("BEGIN")
		transaction = true
		await client.query("SET LOCAL lock_timeout = '5s'")
		await client.query("SET LOCAL statement_timeout = '30s'")
		await client.query("SELECT set_config('app.retire_legacy_user_type', 'true', true)")
		await client.query(readFileSync(LEGACY_USER_TYPE_MIGRATION_URL, "utf8"))
		const result = await inspectLegacyUserType(client)
		if (result.status !== "ready") throw new LegacyUserTypeError("USER_TYPE_RETIREMENT_INCOMPLETE")
		await client.query("COMMIT")
		transaction = false
		return result
	} finally {
		if (transaction) await client.query("ROLLBACK").catch(() => undefined)
		await client.end().catch(() => undefined)
	}
}
