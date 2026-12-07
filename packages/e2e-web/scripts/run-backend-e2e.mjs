#!/usr/bin/env node
/**
 * Backend e2e harness (E2E-6). Runs the existing
 * `pnpm --filter @repo/backend test:e2e` specs against the E2E-2 harness
 * database: a throwaway Postgres container, pushed and demo-seeded, with no
 * app servers. apps/backend/test/setup-env.ts refuses to run unless every
 * database URL the specs could read is this container's.
 */
import { spawnSync } from "node:child_process"
import { randomBytes } from "node:crypto"

import { childEnv, REPO_ROOT, startStack } from "./stack.mjs"

// Every key a spec (or dotenv filling from a developer's .env) could read a database URL from.
const URL_KEYS = ["DATABASE_URL", "POSTGRES_URL", "POSTGRES_PRISMA_URL", "POSTGRES_URL_NON_POOLING", "SUPABASE_DATABASE_URL", "STORAGE_MIRROR_DATABASE_URL"]

let stack
let status = 1
try {
	stack = await startStack({ servers: false })
	const env = childEnv({
		...Object.fromEntries(URL_KEYS.map(key => [key, ""])),
		DATABASE_URL: stack.databaseUrl,
		E2E_HARNESS_DATABASE_URL: stack.databaseUrl,
		...stack.dbTls,
		NODE_ENV: "test",
		BACKGROUND_JOBS_ENABLED: "false",
		CORS_ORIGINS: stack.appOrigin,
		BETTER_AUTH_TRUSTED_ORIGINS: stack.appOrigin,
		BETTER_AUTH_SECRET: randomBytes(32).toString("base64"),
	})
	const result = spawnSync("pnpm", ["--filter", "@repo/backend", "test:e2e", "--ci", ...process.argv.slice(2)], {
		cwd: REPO_ROOT,
		env,
		stdio: "inherit",
	})
	status = result.status ?? 1
} catch (error) {
	console.error(`[e2e] ${error.message}`)
} finally {
	stack?.stop()
}
process.exit(status)
