import assert from "node:assert/strict"
import { spawnSync } from "node:child_process"
import { readFileSync } from "node:fs"
import { dirname, resolve } from "node:path"
import test from "node:test"
import { fileURLToPath } from "node:url"

import {
	ALLOW_PROTECTED_DATABASE_ENV,
	candidateDatabaseUrls,
	databaseNameFromUrl,
	DRIZZLE_FALLBACK_URL,
	evaluateSeedGuard,
	GUARDED_COMMANDS,
	parseEnvFile,
	parseProtectedDatabases,
} from "../dist/seed-guard.js"

const root = resolve(dirname(fileURLToPath(import.meta.url)), "../../..")
const disposable = "postgres://dev:dev@db.example.test:5432/scratch_e2e"
const shared = "postgres://app:secret@10.0.0.5:5432/invoicing"

test("the guard wraps exactly the four root developer commands", () => {
	assert.deepEqual([...GUARDED_COMMANDS], ["db:push", "db:seed", "db:fresh", "db:migrate"])
	const scripts = JSON.parse(readFileSync(resolve(root, "package.json"), "utf8")).scripts
	for (const command of GUARDED_COMMANDS) {
		assert.match(scripts[command], new RegExp(`^node scripts/guard-db\\.mjs ${command} && `))
	}
	for (const [name, script] of Object.entries(scripts)) {
		if (!GUARDED_COMMANDS.includes(name)) assert.doesNotMatch(script, /guard-db/, name)
	}
})

test("production paths and package-level scripts never import or call the guard", () => {
	const productionPaths = [
		"packages/db/src/bootstrap-onprem.ts",
		"packages/db/src/module-schema-command.ts",
		"packages/db/src/module-schema.ts",
		"packages/db/src/apply-custom-migrations.ts",
		"packages/db/src/repair-auth.ts",
		"packages/db/src/repair-company-profile.ts",
		"packages/db/src/repair-legacy-addresses.ts",
		"packages/db/drizzle.config.ts",
		"scripts/import-4m-client.mjs",
		"scripts/setup-onprem.sh",
		"scripts/upgrade-module-schema.sh",
		"apps/backend/start-production.mjs",
	]
	for (const path of productionPaths) {
		assert.doesNotMatch(readFileSync(resolve(root, path), "utf8"), /seed-guard|guard-db/, path)
	}
	const dbScripts = JSON.parse(readFileSync(resolve(root, "packages/db/package.json"), "utf8")).scripts
	for (const [name, script] of Object.entries(dbScripts)) {
		assert.doesNotMatch(script, /seed-guard|guard-db/, `packages/db ${name}`)
	}
})

test("database names are read from the URL without connecting", () => {
	assert.equal(databaseNameFromUrl(shared), "invoicing")
	assert.equal(databaseNameFromUrl("postgresql://localhost/postgres"), "postgres")
	assert.equal(databaseNameFromUrl("postgres://u:p@h:5432/my%20db?sslmode=require"), "my db")
	assert.equal(databaseNameFromUrl("postgres://u:p@h/ignored?dbname=invoicing"), "invoicing")
	assert.equal(databaseNameFromUrl("postgres://invoicing@h"), "invoicing", "no path means the user name")
	assert.equal(databaseNameFromUrl("not a url"), null)
	assert.equal(databaseNameFromUrl("mysql://h/invoicing"), null)
})

test("protected names default to invoicing and accept a comma list", () => {
	assert.deepEqual(parseProtectedDatabases(undefined), ["invoicing"])
	assert.deepEqual(parseProtectedDatabases(" , "), ["invoicing"])
	assert.deepEqual(parseProtectedDatabases("invoicing, cas_prod"), ["invoicing", "cas_prod"])
})

test(".env files parse like dotenv, and the shell wins", () => {
	const file = parseEnvFile(
		[
			"# comment",
			'DATABASE_URL="postgres://h/invoicing" # shared',
			"export POSTGRES_URL=postgres://h/other # note",
			"NODE_ENV='development'",
		].join("\n")
	)
	assert.equal(file.DATABASE_URL, "postgres://h/invoicing")
	assert.equal(file.POSTGRES_URL, "postgres://h/other")
	assert.equal(file.NODE_ENV, "development")
	assert.deepEqual(candidateDatabaseUrls({ DATABASE_URL: disposable }, file), [disposable, "postgres://h/other"])
	assert.deepEqual(candidateDatabaseUrls({}, {}), [DRIZZLE_FALLBACK_URL])
})

test("a non-protected, non-production target behaves as today", () => {
	for (const command of GUARDED_COMMANDS) {
		const decision = evaluateSeedGuard({ command, env: { DATABASE_URL: disposable } })
		assert.deepEqual(decision, { allowed: true, databases: ["scratch_e2e"] })
	}
	assert.equal(evaluateSeedGuard({ command: "db:push", env: {} }).allowed, true, "drizzle fallback db is postgres")
})

test("a protected database is refused with the name and the override in the message", () => {
	const decision = evaluateSeedGuard({ command: "db:seed", env: { DATABASE_URL: shared } })
	assert.equal(decision.allowed, false)
	assert.match(decision.message, /db:seed/)
	assert.match(decision.message, /"invoicing"/)
	assert.match(decision.message, new RegExp(`${ALLOW_PROTECTED_DATABASE_ENV}=invoicing`))
	assert.doesNotMatch(decision.message, /secret/, "credentials are never echoed")
})

test("protection is case-insensitive, honours the configured list and checks every candidate URL", () => {
	assert.equal(evaluateSeedGuard({ command: "db:push", env: { DATABASE_URL: "postgres://h/INVOICING" } }).allowed, false)
	assert.equal(
		evaluateSeedGuard({
			command: "db:push",
			env: { DATABASE_URL: "postgres://h/cas_prod", SEED_PROTECTED_DATABASES: "invoicing,cas_prod" },
		}).allowed,
		false
	)
	assert.equal(
		evaluateSeedGuard({ command: "db:push", env: { DATABASE_URL: disposable }, fileEnv: { POSTGRES_URL: shared } })
			.allowed,
		false,
		"the seed path may read POSTGRES_URL from packages/db/.env"
	)
	assert.equal(
		evaluateSeedGuard({ command: "db:push", env: {}, fileEnv: { DATABASE_URL: shared } }).allowed,
		false,
		"drizzle-kit reads packages/db/.env"
	)
})

test("NODE_ENV=production is refused from the shell or packages/db/.env, even with an override", () => {
	for (const input of [
		{ env: { NODE_ENV: "production", DATABASE_URL: disposable } },
		{ env: { DATABASE_URL: disposable }, fileEnv: { NODE_ENV: "production" } },
		{ env: { NODE_ENV: "production", DATABASE_URL: shared, SEED_ALLOW_PROTECTED_DATABASE: "invoicing" } },
	]) {
		const decision = evaluateSeedGuard({ command: "db:migrate", ...input })
		assert.equal(decision.allowed, false)
		assert.match(decision.message, /NODE_ENV=production/)
	}
})

test("an exact override proceeds and logs the OS user, database and command", () => {
	const decision = evaluateSeedGuard({
		command: "db:push",
		env: { DATABASE_URL: shared, SEED_ALLOW_PROTECTED_DATABASE: "invoicing" },
		osUser: "dev1",
	})
	assert.equal(decision.allowed, true)
	assert.match(decision.overrideLog, /user=dev1 database=invoicing command=db:push/)
	for (const wrong of ["INVOICING", "invoicing2", "true", ""]) {
		const refused = evaluateSeedGuard({
			command: "db:push",
			env: { DATABASE_URL: shared, SEED_ALLOW_PROTECTED_DATABASE: wrong },
		})
		assert.equal(refused.allowed, false, `override "${wrong}" must not match`)
	}
})

test("an unparseable URL fails closed", () => {
	const decision = evaluateSeedGuard({ command: "db:fresh", env: { DATABASE_URL: "::nope::" } })
	assert.equal(decision.allowed, false)
	assert.match(decision.message, /could not be parsed/)
})

// The wrapper also reads the developer's real packages/db/.env, so only cases
// whose outcome can't depend on that file are run as a process here. The
// allowed path is covered by the evaluateSeedGuard tests above.
test("the wrapper exits 1 for a protected target or an unknown command, without connecting", () => {
	const refused = spawnSync(process.execPath, [resolve(root, "scripts/guard-db.mjs"), "db:seed"], {
		env: { PATH: process.env.PATH, DATABASE_URL: shared },
		encoding: "utf8",
	})
	assert.equal(refused.status, 1, refused.stderr)
	assert.match(refused.stderr, /\[seed-guard\] Refusing db:seed/)
	assert.doesNotMatch(refused.stderr, /secret/)
	const unknown = spawnSync(process.execPath, [resolve(root, "scripts/guard-db.mjs"), "db:drop"], { encoding: "utf8" })
	assert.equal(unknown.status, 1)
})
