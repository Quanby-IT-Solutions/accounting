/**
 * Seed guard (E2E-1, flow F2 in docs/DOMAIN-MODEL.md).
 *
 * Makes the four root developer commands (`pnpm db:push`, `db:seed`,
 * `db:fresh`, `db:migrate`) refuse a protected database, such as the shared
 * `invoicing` database, or `NODE_ENV=production`, before anything is written.
 *
 * Adapted from the template's `packages/db/src/seed-guard.ts` (commit
 * `7fab5ac8`). The template checks for a local host. Accounting checks the
 * database *name*, because developers legitimately use remote disposable
 * databases while the shared database must never be pushed or reseeded by
 * accident.
 *
 * Production paths never import this file: `bootstrap-onprem.ts`,
 * `module-schema-command.ts`, `apply-custom-migrations.ts`, `repair:*`,
 * `start-production.mjs` and the on-prem scripts. A test enforces that.
 *
 * Pure functions with no database access. The file uses only erasable
 * TypeScript, so `scripts/guard-db.mjs` can load it with Node's type stripping
 * before the package is built.
 */

/** The root scripts the guard wraps. Package-level scripts stay unguarded by design. */
export const GUARDED_COMMANDS = ["db:push", "db:seed", "db:fresh", "db:migrate"] as const

/** Every key `createDBClient()` and `drizzle.config.ts` may read a connection URL from. */
export const DATABASE_URL_KEYS = [
	"DATABASE_URL",
	"POSTGRES_URL",
	"POSTGRES_PRISMA_URL",
	"POSTGRES_URL_NON_POOLING",
	"SUPABASE_DATABASE_URL",
] as const

export const PROTECTED_DATABASES_ENV = "SEED_PROTECTED_DATABASES"
export const ALLOW_PROTECTED_DATABASE_ENV = "SEED_ALLOW_PROTECTED_DATABASE"
export const DEFAULT_PROTECTED_DATABASES = ["invoicing"] as const

/** `drizzle-kit` falls back to this when no URL is configured (`drizzle.config.ts`). */
export const DRIZZLE_FALLBACK_URL = "postgresql://localhost/postgres"

type Env = Readonly<Record<string, string | undefined>>

export type SeedGuardDecision =
	| { allowed: true; databases: string[]; overrideLog?: string }
	| { allowed: false; message: string }

/** Comma list from `SEED_PROTECTED_DATABASES`, or the default (`invoicing`). */
export function parseProtectedDatabases(value: string | undefined): string[] {
	const names = (value ?? "")
		.split(",")
		.map(name => name.trim())
		.filter(Boolean)
	return names.length > 0 ? names : [...DEFAULT_PROTECTED_DATABASES]
}

/**
 * The database a connection URL targets, without connecting.
 * With no path, Postgres uses the user name. Returns null when unparseable.
 */
export function databaseNameFromUrl(url: string): string | null {
	let parsed: URL
	try {
		parsed = new URL(url)
	} catch {
		return null
	}
	if (!/^postgres(ql)?:$/i.test(parsed.protocol)) return null
	const fromPath = decodeURIComponent(parsed.pathname.replace(/^\/+/, ""))
	const fromQuery = parsed.searchParams.get("dbname")
	const name = fromQuery || fromPath || decodeURIComponent(parsed.username)
	return name || null
}

/**
 * Minimal `.env` reader, matching how `client.ts` and `dotenv` read
 * `KEY=value` lines, with optional quotes and trailing ` # comments`.
 */
export function parseEnvFile(text: string): Record<string, string> {
	const result: Record<string, string> = {}
	for (const line of text.split(/\r?\n/)) {
		const match = line.match(/^\s*(?:export\s+)?([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)$/)
		if (!match) continue
		let value = match[2] ?? ""
		const quoted = value.match(/^\s*(["'])(.*)\1\s*(?:#.*)?$/)
		if (quoted) {
			value = quoted[2] ?? ""
		} else {
			const comment = value.search(/\s+#/)
			if (comment >= 0) value = value.slice(0, comment)
			value = value.trim()
		}
		result[match[1]!] = value
	}
	return result
}

/**
 * Every URL the wrapped command could connect with. Like `dotenv`, the shell
 * wins over `packages/db/.env`. When no URL is set at all, drizzle-kit's
 * fallback is checked too.
 */
export function candidateDatabaseUrls(env: Env, fileEnv: Env): string[] {
	const urls = new Set<string>()
	for (const key of DATABASE_URL_KEYS) {
		const value = env[key]?.trim() || fileEnv[key]?.trim()
		if (value) urls.add(value)
	}
	if (urls.size === 0) urls.add(DRIZZLE_FALLBACK_URL)
	return [...urls]
}

/**
 * Decide whether a guarded command may run. It refuses (fails closed) when:
 * - `NODE_ENV` is `production` (shell or `packages/db/.env`), with no override;
 * - any candidate URL can't be parsed to a database name;
 * - any candidate database is protected, unless `SEED_ALLOW_PROTECTED_DATABASE`
 *   equals that exact name. An override is logged.
 */
export function evaluateSeedGuard(input: {
	command: string
	env: Env
	fileEnv?: Env
	osUser?: string
}): SeedGuardDecision {
	const env = input.env
	const fileEnv = input.fileEnv ?? {}
	const pick = (key: string) => env[key] ?? fileEnv[key]

	if (pick("NODE_ENV") === "production") {
		return {
			allowed: false,
			message:
				`Refusing ${input.command}: NODE_ENV=production. Developer database commands never run against production. ` +
				"Production schema changes go through bootstrap:onprem or module-schema.",
		}
	}

	const protectedNames = parseProtectedDatabases(pick(PROTECTED_DATABASES_ENV))
	const allow = pick(ALLOW_PROTECTED_DATABASE_ENV)?.trim()
	const databases: string[] = []
	let overrideLog: string | undefined

	for (const url of candidateDatabaseUrls(env, fileEnv)) {
		const name = databaseNameFromUrl(url)
		if (!name) {
			return {
				allowed: false,
				message: `Refusing ${input.command}: a configured database URL could not be parsed, so its database name is unknown.`,
			}
		}
		databases.push(name)
		const isProtected = protectedNames.some(p => p.toLowerCase() === name.toLowerCase())
		if (!isProtected) continue
		if (allow && allow === name) {
			overrideLog =
				`[seed-guard] override: user=${input.osUser ?? "unknown"} database=${name} command=${input.command} ` +
				`(${ALLOW_PROTECTED_DATABASE_ENV}=${name})`
			continue
		}
		return {
			allowed: false,
			message:
				`Refusing ${input.command}: database "${name}" is protected (${PROTECTED_DATABASES_ENV}=${protectedNames.join(",")}). ` +
				`It may be the shared database. Point DATABASE_URL at a disposable database, or, only if you are certain, ` +
				`set ${ALLOW_PROTECTED_DATABASE_ENV}=${name}.`,
		}
	}

	return overrideLog ? { allowed: true, databases, overrideLog } : { allowed: true, databases }
}
