#!/usr/bin/env node
// Seed guard wrapper (E2E-1). Runs before the four root developer database
// commands: `pnpm db:push`, `db:seed`, `db:fresh` and `db:migrate`.
//   node scripts/guard-db.mjs <command>
// Exits 1 before any write when the target is a protected database or
// NODE_ENV=production. It never connects to a database. Production paths
// (bootstrap:onprem, module-schema, apply-custom-migrations, repair:*,
// start-production.mjs) don't call it.
import { existsSync, readFileSync } from "node:fs"
import { userInfo } from "node:os"
import { dirname, resolve } from "node:path"
import { fileURLToPath } from "node:url"

// Loaded from source through Node's type stripping, so it works before a build.
import { evaluateSeedGuard, GUARDED_COMMANDS, parseEnvFile } from "../packages/db/src/seed-guard.ts"

const command = process.argv[2]
if (!GUARDED_COMMANDS.includes(command)) {
	console.error(`[seed-guard] unknown command "${command}". Expected one of: ${GUARDED_COMMANDS.join(", ")}`)
	process.exit(1)
}

// The wrapped commands run in packages/db, where dotenv reads packages/db/.env.
const root = resolve(dirname(fileURLToPath(import.meta.url)), "..")
const envFile = resolve(root, "packages/db/.env")
const fileEnv = existsSync(envFile) ? parseEnvFile(readFileSync(envFile, "utf8")) : {}

let osUser = "unknown"
try {
	osUser = userInfo().username
} catch {
	// Some containers have no passwd entry; the log still names the database.
}

const decision = evaluateSeedGuard({ command, env: process.env, fileEnv, osUser })
if (!decision.allowed) {
	console.error(`[seed-guard] ${decision.message}`)
	process.exit(1)
}
if (decision.overrideLog) console.warn(decision.overrideLog)
