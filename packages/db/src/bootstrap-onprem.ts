import { spawnSync } from "node:child_process"
import { randomUUID } from "node:crypto"
import { fileURLToPath, pathToFileURL } from "node:url"
import { hashPassword } from "better-auth/crypto"
import { is } from "drizzle-orm"
import { getTableConfig, PgTable } from "drizzle-orm/pg-core"
import { Client } from "pg"

import { getPasswordPolicyErrors } from "@repo/contracts/password-policy"

import { databaseConnectionOptions } from "./connection-options.js"
import { historicalDocumentNumberFunctionSql } from "./historical-schema.js"
import * as schema from "./schema.js"

type Environment = Record<string, string | undefined>
type QueryResult = { rows: Record<string, unknown>[] }
export interface OnPremiseBootstrapClient {
	connect(): Promise<unknown>
	query(text: string, values?: unknown[]): Promise<QueryResult>
	end(): Promise<unknown>
}

type BootstrapDependencies = {
	runCommand?: (args: string[], environment: Environment) => Promise<void>
	hashPassword?: (password: string) => Promise<string>
	createId?: () => string
}

function failure(code: string): Error & { code: string } {
	return Object.assign(new Error(code), { code })
}

/** No dotenv fallback: this command must receive its local target explicitly. */
export function resolveOnPremiseBootstrapTarget(environment: Environment) {
	if (environment.DEPLOYMENT_MODE !== "onpremise") throw failure("ONPREM_MODE_REQUIRED")
	let url: URL
	try {
		url = new URL(environment.DATABASE_URL ?? "")
	} catch {
		throw failure("ONPREM_LOCAL_DATABASE_REQUIRED")
	}
	if (
		!["postgres:", "postgresql:"].includes(url.protocol) ||
		!["postgres", "localhost", "127.0.0.1", "[::1]"].includes(url.hostname) ||
		url.pathname !== "/qaccounting" ||
		url.username !== "qaccounting" ||
		!url.password ||
		url.search ||
		url.hash ||
		environment.DB_SSL_MODE !== "disable" ||
		environment.DB_ALLOW_LOCAL_PLAINTEXT !== "true"
	) {
		throw failure("ONPREM_LOCAL_DATABASE_REQUIRED")
	}
	const options = databaseConnectionOptions(url.toString(), environment)
	if (options.ssl !== false) throw failure("ONPREM_LOCAL_DATABASE_REQUIRED")
	return options
}

function normalizeSqlType(value: string) {
	return value
		.replace(/\s+/g, "")
		.replace(/^serial$/, "integer")
		.replace(/^timestamp$/, "timestampwithouttimezone")
}

/** Match every application column before allowing a read-only initialized result. */
export const ONPREM_EXPECTED_COLUMNS = Object.values(schema)
	.filter(value => is(value, PgTable))
	.flatMap(table => {
		const config = getTableConfig(table)
		return config.columns.map(column => ({
			table_name: config.name,
			column_name: column.name,
			// This Drizzle version reports the scalar SQL type separately from
			// dimensions; PostgreSQL's catalog reports both together as text[].
			sql_type: normalizeSqlType(column.getSQLType() + "[]".repeat(column.dimensions ?? 0)),
			not_null: column.notNull,
		}))
	})

export const ONPREM_DATABASE_OBJECTS_SQL = `
	SELECT (
		EXISTS (
			SELECT 1 FROM pg_catalog.pg_class c
			JOIN pg_catalog.pg_namespace n ON n.oid = c.relnamespace
			WHERE n.nspname NOT IN ('pg_catalog', 'information_schema')
				AND n.nspname !~ '^pg_(toast|temp)'
		) OR EXISTS (
			SELECT 1 FROM pg_catalog.pg_type t
			JOIN pg_catalog.pg_namespace n ON n.oid = t.typnamespace
			WHERE n.nspname NOT IN ('pg_catalog', 'information_schema')
				AND n.nspname !~ '^pg_(toast|temp)' AND t.typtype IN ('e', 'd')
		) OR EXISTS (
			SELECT 1 FROM pg_catalog.pg_proc p
			JOIN pg_catalog.pg_namespace n ON n.oid = p.pronamespace
			WHERE n.nspname NOT IN ('pg_catalog', 'information_schema')
				AND n.nspname !~ '^pg_(toast|temp)'
		) OR EXISTS (
			SELECT 1 FROM pg_catalog.pg_namespace
			WHERE nspname NOT IN ('public', 'pg_catalog', 'information_schema')
				AND nspname !~ '^pg_(toast|temp)'
		) OR EXISTS (
			SELECT 1 FROM pg_catalog.pg_extension WHERE extname <> 'plpgsql'
		)
	) AS has_objects
`

export const ONPREM_SCHEMA_COLUMNS_SQL = `
	SELECT c.relname AS table_name, a.attname AS column_name,
		pg_catalog.format_type(a.atttypid, a.atttypmod) AS sql_type,
		a.attnotnull AS not_null
	FROM pg_catalog.pg_attribute a
	JOIN pg_catalog.pg_class c ON c.oid = a.attrelid
	JOIN pg_catalog.pg_namespace n ON n.oid = c.relnamespace
	WHERE n.nspname = 'public' AND c.relkind IN ('r', 'p')
		AND a.attnum > 0 AND NOT a.attisdropped
`

const ADMIN_READY_SQL = `
	SELECT EXISTS (
		SELECT 1 FROM public.users u
		JOIN public.accounts a ON a.user_id = u.id
		WHERE u.role = 'super_administrator' AND u."isAdmin" = true
			AND u.email_verified = true AND a.provider_id = 'credential'
			AND a.password IS NOT NULL AND a.password <> ''
	) AS admin_ready
`

function hasCompleteSchema(rows: Record<string, unknown>[]) {
	const actual = new Map(rows.map(column => [`${column.table_name}.${column.column_name}`, column]))
	return ONPREM_EXPECTED_COLUMNS.every(expected => {
		const column = actual.get(`${expected.table_name}.${expected.column_name}`)
		return (
			column &&
			typeof column.sql_type === "string" &&
			normalizeSqlType(column.sql_type) === expected.sql_type &&
			column.not_null === expected.not_null
		)
	})
}

function administratorSettings(environment: Environment) {
	const email = environment.ONPREM_ADMIN_EMAIL?.trim().toLowerCase() ?? ""
	const name = environment.ONPREM_ADMIN_NAME?.trim() ?? ""
	const password = environment.ONPREM_ADMIN_PASSWORD ?? ""
	if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 254 || !name || name.length > 200)
		throw failure("ONPREM_ADMIN_IDENTITY_REQUIRED")
	if (getPasswordPolicyErrors(password).length > 0) throw failure("ONPREM_ADMIN_PASSWORD_POLICY")
	return { email, name, password }
}

async function runBootstrapCommand(args: string[], environment: Environment) {
	const result = spawnSync("pnpm", args, {
		cwd: fileURLToPath(new URL("../", import.meta.url)),
		env: {
			...environment,
			NODE_ENV: "production",
			DOTENV_CONFIG_PATH: "/dev/null",
			DOTENV_CONFIG_QUIET: "true",
			CI: "true",
		},
		encoding: "utf8",
		maxBuffer: 20 * 1024 * 1024,
		timeout: 5 * 60 * 1000,
		stdio: ["ignore", "pipe", "pipe"],
	})
	// Database tools can print connection URLs on failure. Keep their captured
	// output private and return only this fixed diagnostic to the operator.
	if (result.error || result.status !== 0) throw failure("ONPREM_SCHEMA_COMMAND_FAILED")
}

/** Explicit, fresh-database-only bootstrap. Existing rows and credentials never change. */
export async function bootstrapOnPremiseDatabase(
	client: OnPremiseBootstrapClient,
	environment: Environment,
	dependencies: BootstrapDependencies = {}
) {
	resolveOnPremiseBootstrapTarget(environment)
	const runCommand = dependencies.runCommand ?? runBootstrapCommand
	let locked = false
	let transaction = false
	try {
		await client.connect()
		const identity = await client.query(
			`SELECT current_database() AS database_name, current_user AS role_name,
			 r.rolsuper AS superuser, r.rolcreatedb AS create_database, r.rolcreaterole AS create_role
			 FROM pg_catalog.pg_roles r WHERE r.rolname = current_user`
		)
		const role = identity.rows[0]
		if (
			role?.database_name !== "qaccounting" ||
			role.role_name !== "qaccounting" ||
			role.superuser !== false ||
			role.create_database !== false ||
			role.create_role !== false
		)
			throw failure("ONPREM_APPLICATION_ROLE_REQUIRED")
		const lock = await client.query("SELECT pg_try_advisory_lock(719304682) AS locked")
		if (lock.rows[0]?.locked !== true) throw failure("ONPREM_BOOTSTRAP_ALREADY_RUNNING")
		locked = true
		const objects = await client.query(ONPREM_DATABASE_OBJECTS_SQL)
		if (objects.rows[0]?.has_objects !== false) {
			const columns = await client.query(ONPREM_SCHEMA_COLUMNS_SQL)
			if (hasCompleteSchema(columns.rows)) {
				const admin = await client.query(ADMIN_READY_SQL)
				if (admin.rows[0]?.admin_ready === true) return { status: "already-initialized" as const }
			}
			throw failure("ONPREM_DATABASE_NOT_EMPTY")
		}

		// Check credentials before the first schema write. This path never reads
		// sample-account seeds, invokes fix-enum, or contacts an email service.
		const administrator = administratorSettings(environment)
		const passwordHash = await (dependencies.hashPassword ?? hashPassword)(administrator.password)
		// The current schema declares the lookup expression index. Prepare only
		// its function, after the fresh-target and credential checks above.
		await client.query(historicalDocumentNumberFunctionSql())
		await runCommand(["exec", "drizzle-kit", "push", "--force"], environment)
		await runCommand(["exec", "tsx", "src/apply-custom-migrations.ts"], environment)
		const columns = await client.query(ONPREM_SCHEMA_COLUMNS_SQL)
		if (!hasCompleteSchema(columns.rows)) throw failure("ONPREM_SCHEMA_INCOMPLETE")

		await client.query("BEGIN")
		transaction = true
		await client.query("SET LOCAL lock_timeout = '5s'")
		await client.query("SET LOCAL statement_timeout = '30s'")
		await client.query("LOCK TABLE public.users IN ACCESS EXCLUSIVE MODE")
		const users = await client.query("SELECT EXISTS (SELECT 1 FROM public.users) AS has_users")
		if (users.rows[0]?.has_users !== false) throw failure("ONPREM_DATABASE_NOT_EMPTY")
		const userId = (dependencies.createId ?? randomUUID)()
		await client.query(
			`INSERT INTO public.users
				(id, email, name, fullname, username, role, "isAdmin",
				 email_verified, company_id, branch_id, must_change_password, password_expires_at)
			 VALUES ($1, $2, $3, $3, 'onprem-administrator', 'super_administrator', true,
				 true, NULL, NULL, true, NULL)`,
			[userId, administrator.email, administrator.name]
		)
		await client.query(
			`INSERT INTO public.accounts (id, account_id, provider_id, user_id, password)
			 VALUES ($1, $2, 'credential', $2, $3)`,
			[`${userId}-credential`, userId, passwordHash]
		)
		await client.query(
			"INSERT INTO public.password_history (user_id, password_hash) VALUES ($1, $2)",
			[userId, passwordHash]
		)
		await client.query("COMMIT")
		transaction = false
		return { status: "initialized" as const }
	} catch (error) {
		if (transaction) await client.query("ROLLBACK").catch(() => undefined)
		throw error
	} finally {
		if (locked) await client.query("SELECT pg_advisory_unlock(719304682)").catch(() => undefined)
		await client.end().catch(() => undefined)
	}
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
	try {
		if (process.argv.slice(2).length) {
			if (process.argv.length === 3 && process.argv[2] === "--help") {
				console.log("Explicit local setup: pnpm --dir packages/db bootstrap:onprem")
				process.exit(0)
			}
			throw failure("ONPREM_INVALID_ARGUMENTS")
		}
		const options = resolveOnPremiseBootstrapTarget(process.env)
		const result = await bootstrapOnPremiseDatabase(new Client(options), process.env)
		console.log(
			result.status === "initialized"
				? "Local database initialized with one administrator. Change the initial password after signing in."
				: "Local database is already initialized. Existing accounts and data were preserved."
		)
	} catch (error) {
		const code =
			error instanceof Error && "code" in error ? String(error.code) : "ONPREM_BOOTSTRAP_FAILED"
		const safeCode = /^ONPREM_[A-Z_]+$/.test(code) ? code : "ONPREM_BOOTSTRAP_FAILED"
		console.error(`Local database bootstrap failed (${safeCode}).`)
		process.exitCode = 1
	}
}
