import { readFileSync } from "node:fs"
import { resolve } from "node:path"
import type { Pool } from "pg"

import { createDBClient } from "@repo/db/client"

export const MIRROR_BASE_MIGRATION_PATH = resolve(
	__dirname,
	"../../../../../packages/db/src/migrations/20261103010000_storage_mirror.sql"
)
export const MIRROR_MIGRATION_PATH = resolve(
	__dirname,
	"../../../../../packages/db/src/migrations/20261103020000_storage_mirror_nodes.sql"
)

/** Catalog-only contract; no business rows or file metadata are inspected. */
export const MIRROR_SCHEMA_COLUMNS = {
	storage_mirror_schema: {
		singleton: ["bool", false],
		version: ["int4", false],
		installed_at: ["timestamptz", false],
		cloud_destination_fingerprint: ["text", true],
	},
	storage_mirror_generations: {
		generation: ["uuid", false],
		logical_key: ["text", false],
		company_id: ["text", true],
		operation: ["text", false],
		source_generation: ["uuid", true],
		sha256: ["text", true],
		byte_size: ["int4", false],
		content_type: ["text", true],
		metadata: ["jsonb", false],
		status: ["text", false],
		local_available: ["bool", false],
		cloud_available: ["bool", false],
		acknowledged_at: ["timestamptz", true],
		local_attempts: ["int4", false],
		cloud_attempts: ["int4", false],
		local_next_retry_at: ["timestamptz", false],
		cloud_next_retry_at: ["timestamptz", false],
		created_at: ["timestamptz", false],
		updated_at: ["timestamptz", false],
	},
	storage_mirror_current: { logical_key: ["text", false], generation: ["uuid", false] },
	storage_mirror_nodes: {
		node_id: ["text", false],
		generation: ["uuid", false],
		local_available: ["bool", false],
		local_attempts: ["int4", false],
		cloud_attempts: ["int4", false],
		local_next_retry_at: ["timestamptz", false],
		cloud_next_retry_at: ["timestamptz", false],
		updated_at: ["timestamptz", false],
	},
} as const

const EXPECTED_CONSTRAINTS = [
	"storage_mirror_schema_pkey",
	"storage_mirror_generations_pkey",
	"storage_mirror_current_pkey",
	"storage_mirror_generations_logical_key_generation_key",
	"storage_mirror_current_generation_key",
	"storage_mirror_generations_logical_key_source_generation_fkey",
	"storage_mirror_current_logical_key_generation_fkey",
	"storage_mirror_generation_integrity",
	"storage_mirror_publication_ack",
	"storage_mirror_abandon_ack",
] as const
const NODE_CONSTRAINTS = [
	"storage_mirror_cloud_destination_check",
	"storage_mirror_nodes_pkey",
	"storage_mirror_nodes_generation_fkey",
	"storage_mirror_nodes_id_check",
	"storage_mirror_nodes_attempts_check",
]

type QueryPool = Pick<Pool, "query">
export interface MirrorSchemaInspection {
	status: "missing" | "compatible" | "upgrade-required" | "incompatible"
	version: number | null
}

export async function inspectMirrorSchema(pool: QueryPool): Promise<MirrorSchemaInspection> {
	const tables = Object.keys(MIRROR_SCHEMA_COLUMNS)
	const { rows } = await pool.query(
		`
		SELECT table_name, column_name, udt_name, is_nullable
		FROM information_schema.columns WHERE table_schema = 'public' AND table_name = ANY($1::text[])
	`,
		[tables]
	)
	if (!rows.length) return { status: "missing", version: null }
	const actual = new Map(rows.map(row => [`${row.table_name}.${row.column_name}`, row]))
	const versions = await pool.query(
		"SELECT version FROM public.storage_mirror_schema WHERE singleton = true"
	)
	const version =
		versions.rows.length === 1 && Number.isInteger(versions.rows[0]?.version)
			? Number(versions.rows[0].version)
			: null
	if (version !== 1 && version !== 2) return { status: "incompatible", version }
	for (const [table, columns] of Object.entries(MIRROR_SCHEMA_COLUMNS)) {
		if (table === "storage_mirror_nodes" && version === 1) {
			// A partial node migration is not a clean v1 schema.
			if (rows.some(row => row.table_name === table)) return { status: "incompatible", version }
			continue
		}
		for (const [name, [type, nullable]] of Object.entries(columns)) {
			if (
				table === "storage_mirror_schema" &&
				name === "cloud_destination_fingerprint" &&
				version === 1
			)
				continue
			const column = actual.get(`${table}.${name}`)
			if (!column || column.udt_name !== type || (column.is_nullable === "YES") !== nullable)
				return { status: "incompatible", version: null }
		}
	}
	const constraints = await pool.query(
		`
		SELECT c.conname FROM pg_catalog.pg_constraint c
		JOIN pg_catalog.pg_class t ON t.oid = c.conrelid
		JOIN pg_catalog.pg_namespace n ON n.oid = t.relnamespace
		WHERE n.nspname = 'public' AND t.relname = ANY($1::text[])
	`,
		[tables]
	)
	const names = new Set(constraints.rows.map(row => row.conname))
	if (EXPECTED_CONSTRAINTS.some(name => !names.has(name)))
		return { status: "incompatible", version: null }
	if (version === 2 && NODE_CONSTRAINTS.some(name => !names.has(name)))
		return { status: "incompatible", version }
	return { status: version === 2 ? "compatible" : "upgrade-required", version }
}

export class MirrorSchemaCommandError extends Error {
	constructor(public readonly code: string) {
		super(code)
		this.name = "MirrorSchemaCommandError"
	}
}

export function parseMirrorSchemaArguments(args: string[]): "inspect" | "apply" | "help" {
	if (!args.length) return "inspect"
	if (args.length === 1 && args[0] === "--apply") return "apply"
	if (args.length === 1 && args[0] === "--help") return "help"
	throw new MirrorSchemaCommandError("MIRROR_SCHEMA_INVALID_ARGUMENTS")
}

interface SchemaCommandDependencies {
	poolFactory?: (url: string) => Pick<Pool, "query" | "end">
	readSql?: (path: string) => string
}

export async function runMirrorSchemaCommand(
	args: string[],
	environment: Record<string, string | undefined>,
	dependencies: SchemaCommandDependencies = {}
) {
	const action = parseMirrorSchemaArguments(args)
	if (action === "help") return { status: "help" as const }
	const databaseUrl = environment.DATABASE_URL?.trim()
	if (!databaseUrl)
		throw new MirrorSchemaCommandError("MIRROR_SCHEMA_EXPLICIT_DATABASE_URL_REQUIRED")
	const pool = (dependencies.poolFactory ?? (url => createDBClient(url).$client))(databaseUrl)
	try {
		const before = await inspectMirrorSchema(pool)
		if (action === "inspect" || before.status === "compatible") return before
		if (before.status === "incompatible")
			throw new MirrorSchemaCommandError("MIRROR_SCHEMA_INCOMPATIBLE")
		const readSql = dependencies.readSql ?? (path => readFileSync(path, "utf8"))
		if (before.status === "missing") await pool.query(readSql(MIRROR_BASE_MIGRATION_PATH))
		await pool.query(readSql(MIRROR_MIGRATION_PATH))
		const after = await inspectMirrorSchema(pool)
		if (after.status !== "compatible")
			throw new MirrorSchemaCommandError("MIRROR_SCHEMA_VERIFY_FAILED")
		return { status: "applied" as const, version: after.version }
	} finally {
		await pool.end().catch(() => undefined)
	}
}

if (require.main === module) {
	runMirrorSchemaCommand(process.argv.slice(2), process.env)
		.then(result => {
			if (result.status === "help")
				console.log(
					"Inspect: node apps/backend/dist/modules/storage-mirror/schema-command.js\nInstall/upgrade the reviewed additive schema to v2: append --apply. Stop v1 backends first. DATABASE_URL must be explicit."
				)
			else {
				console.log(`File mirror schema: ${result.status}; version ${result.version ?? "none"}.`)
				if (["incompatible", "missing", "upgrade-required"].includes(result.status))
					process.exitCode = 1
			}
		})
		.catch(error => {
			const code =
				error instanceof MirrorSchemaCommandError ? error.code : "MIRROR_SCHEMA_COMMAND_FAILED"
			console.error(`File mirror schema command failed (${code}).`)
			process.exitCode = 1
		})
}
