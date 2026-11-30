import assert from "node:assert/strict"
import { spawnSync } from "node:child_process"
import test from "node:test"

import {
	inspectModuleSchema,
	MODULE_SCHEMA_COLUMNS,
	MODULE_SCHEMA_MIGRATIONS,
	parseModuleSchemaArguments,
	runModuleSchemaCommand,
} from "../dist/module-schema.js"

function fixture({
	base = true,
	locked = false,
	wrongDatabase = false,
	failMigration,
	failMigrations = [],
} = {}) {
	const calls = []
	return {
		calls,
		query: async (text, values) => {
			calls.push({ text, values })
			if (text === "SELECT current_database() AS database")
				return { rows: [{ database: wrongDatabase ? "another_database" : "accounting_test" }] }
			if (text.includes("pg_try_advisory_lock")) return { rows: [{ acquired: !locked }] }
			if (text.includes("SELECT tablename"))
				return {
					rows: base
						? [
								"companies",
								"users",
								"branches",
								"pos_terminals",
								"sales_invoice",
								"sales_invoice_line",
								"products_services",
							].map(tablename => ({ tablename }))
						: [],
				}
			const failure = failMigrations.find(failure => text.includes(failure.match))
			if (failure || (failMigration && text.includes(failMigration)))
				throw Object.assign(
					new Error("postgres://synthetic-user:synthetic-private-value@example.invalid/private-db"),
					{ code: failure?.sqlState ?? "42703" }
				)
			return { rows: [] }
		},
	}
}

test("catalog inspection covers all current tables without reading financial records or changing data", async () => {
	const client = fixture()
	const result = await inspectModuleSchema(client)
	assert.equal(result.status, "migration_required")
	assert.ok(result.checkedTables > 50)
	assert.ok(result.missingColumns.includes("sales_invoice.beneficiary_id_type"))
	assert.ok(result.missingColumns.includes("products_services.statutory_discount_classification"))
	assert.equal(
		new Set(MODULE_SCHEMA_COLUMNS.map(x => `${x.table}.${x.column}`)).size,
		MODULE_SCHEMA_COLUMNS.length
	)
	for (const { text } of client.calls) {
		assert.doesNotMatch(text, /\b(?:INSERT|UPDATE|DELETE|ALTER|CREATE|DROP|TRUNCATE)\b/i)
		assert.doesNotMatch(
			text,
			/\bFROM\s+(?:public\.)?(?:sales_invoice|products_services|users|companies)\b/i
		)
	}
})

test("default command is inspect only and checks the selected database before catalogs", async () => {
	const client = fixture()
	const result = await runModuleSchemaCommand(client, {
		apply: false,
		expectedDatabase: "accounting_test",
	})
	assert.equal(result.status, "migration_required")
	assert.deepEqual(result.applied, [])
	assert.deepEqual(result.migrationFailures, [])
	assert.equal(client.calls[0].text, "SELECT current_database() AS database")
	assert.ok(client.calls.every(({ text }) => !text.includes("advisory_lock") && text !== "BEGIN"))
})

test("database mismatch stops before inspection or mutation", async () => {
	const client = fixture({ wrongDatabase: true })
	await assert.rejects(
		runModuleSchemaCommand(client, { apply: true, expectedDatabase: "accounting_test" }),
		{ code: "MODULE_SCHEMA_WRONG_DATABASE" }
	)
	assert.equal(client.calls.length, 1)
})

test("another upgrade holds the session lock and prevents all DDL", async () => {
	const client = fixture({ locked: true })
	await assert.rejects(
		runModuleSchemaCommand(client, { apply: true, expectedDatabase: "accounting_test" }),
		{ code: "MODULE_SCHEMA_UPGRADE_IN_PROGRESS" }
	)
	assert.equal(client.calls.length, 2)
})

test("an absent base schema is reported without creating or seeding it", async () => {
	const client = fixture({ base: false })
	await assert.rejects(
		runModuleSchemaCommand(client, { apply: true, expectedDatabase: "accounting_test" }),
		{ code: "MODULE_SCHEMA_BASE_SETUP_REQUIRED" }
	)
	assert.ok(client.calls.every(({ text }) => text !== "BEGIN"))
	assert.equal(client.calls.at(-1).text, "SELECT pg_advisory_unlock(719304689)")
})

test("apply executes only reviewed migrations with bounded transactional locks and physical invoice names", async () => {
	const client = fixture()
	const result = await runModuleSchemaCommand(client, {
		apply: true,
		expectedDatabase: "accounting_test",
	})
	assert.deepEqual(result.applied, [...MODULE_SCHEMA_MIGRATIONS])
	assert.deepEqual(result.migrationFailures, [])
	assert.deepEqual(MODULE_SCHEMA_MIGRATIONS.slice(0, 4), [
		"20261128120000_invoice_beneficiary_identity.sql",
		"20261128123000_invoice_statutory_discount_breakdown.sql",
		"20261128130000_statutory_benefit_classifications.sql",
		"20261128140000_invoice_offline_reference.sql",
	])
	assert.equal(
		client.calls.filter(({ text }) => text === "BEGIN").length,
		MODULE_SCHEMA_MIGRATIONS.length
	)
	assert.equal(
		client.calls.filter(({ text }) => text === "COMMIT").length,
		MODULE_SCHEMA_MIGRATIONS.length
	)
	assert.equal(
		client.calls.filter(({ text }) => text === "SET LOCAL lock_timeout='5s'").length,
		MODULE_SCHEMA_MIGRATIONS.length
	)
	const migrations = client.calls.filter(
		({ text }) => text.includes("CREATE") || text.includes("ALTER")
	)
	assert.equal(migrations.length, MODULE_SCHEMA_MIGRATIONS.length)
	for (const { text } of migrations) {
		assert.doesNotMatch(text, /\bsales_invoices\b/)
		assert.doesNotMatch(text, /^BEGIN;|^COMMIT;/m)
	}
	assert.equal(
		result.status,
		"migration_required",
		"unrelated missing application objects must remain visible after reviewed upgrades"
	)
	assert.equal(client.calls.at(-1).text, "SELECT pg_advisory_unlock(719304689)")
})

test("a failed invoice migration rolls back only that file, continues later upgrades and redacts errors", async () => {
	const client = fixture({ failMigration: "ADD COLUMN IF NOT EXISTS beneficiary_id_type" })
	const result = await runModuleSchemaCommand(client, {
		apply: true,
		expectedDatabase: "accounting_test",
	})
	assert.equal(result.status, "migration_required")
	assert.deepEqual(result.migrationFailures, [
		{ migration: "20261128120000_invoice_beneficiary_identity.sql", sqlState: "42703" },
	])
	assert.deepEqual(result.applied, MODULE_SCHEMA_MIGRATIONS.slice(1))
	assert.doesNotMatch(JSON.stringify(result), /synthetic-private-value|example\.invalid|postgres:/)
	assert.equal(client.calls.filter(({ text }) => text === "ROLLBACK").length, 1)
	assert.equal(
		client.calls.filter(({ text }) => text === "COMMIT").length,
		MODULE_SCHEMA_MIGRATIONS.length - 1
	)
	assert.ok(
		client.calls.some(({ text }) =>
			text.includes("ADD COLUMN IF NOT EXISTS statutory_discount_breakdown")
		)
	)
	assert.equal(client.calls.at(-1).text, "SELECT pg_advisory_unlock(719304689)")
})

test("adjustment and unsupported EIS failures are aggregated after all four independent invoice upgrades", async () => {
	const client = fixture({
		failMigrations: [
			{ match: 'CREATE TABLE IF NOT EXISTS "adjustment_documents"', sqlState: "42703" },
			{ match: "CREATE TABLE IF NOT EXISTS public.eis_submissions", sqlState: "0A000" },
		],
	})
	const result = await runModuleSchemaCommand(client, {
		apply: true,
		expectedDatabase: "accounting_test",
	})
	assert.equal(result.status, "migration_required")
	assert.deepEqual(
		result.applied,
		MODULE_SCHEMA_MIGRATIONS.filter(
			name =>
				![
					"20260828120000_add_adjustment_documents.sql",
					"20261128150000_bir_eis_submissions.sql",
				].includes(name)
		)
	)
	assert.deepEqual(result.migrationFailures, [
		{ migration: "20260828120000_add_adjustment_documents.sql", sqlState: "42703" },
		{ migration: "20261128150000_bir_eis_submissions.sql", sqlState: "0A000" },
	])
	assert.equal(
		client.calls.filter(({ text }) => text === "BEGIN").length,
		MODULE_SCHEMA_MIGRATIONS.length
	)
	assert.equal(
		client.calls.filter(({ text }) => text === "COMMIT").length,
		MODULE_SCHEMA_MIGRATIONS.length - 2
	)
	assert.equal(client.calls.filter(({ text }) => text === "ROLLBACK").length, 2)
	assert.doesNotMatch(JSON.stringify(result), /synthetic-private-value|example\.invalid|postgres:/)
	assert.equal(client.calls.at(-1).text, "SELECT pg_advisory_unlock(719304689)")
})

test("arguments cannot select arbitrary migrations or silently consume another flag as a database", () => {
	assert.deepEqual(parseModuleSchemaArguments([]), {
		apply: false,
		help: false,
		expectedDatabase: undefined,
	})
	assert.deepEqual(
		parseModuleSchemaArguments(["--apply", "--expected-database", "accounting_test"]),
		{ apply: true, help: false, expectedDatabase: "accounting_test" }
	)
	for (const args of [
		["--apply", "--apply"],
		["--migration", "arbitrary.sql"],
		["--expected-database"],
		["--expected-database", "--apply"],
	]) {
		assert.throws(() => parseModuleSchemaArguments(args), {
			code: "MODULE_SCHEMA_INVALID_ARGUMENTS",
		})
	}
})

test("CLI help needs no database and configuration errors cannot expose the supplied URL", () => {
	const url = new URL("../dist/module-schema-command.js", import.meta.url)
	const env = {
		...process.env,
		DATABASE_URL: "postgres://synthetic-user:synthetic-private-value@example.invalid/private-db",
	}
	const help = spawnSync(process.execPath, [url.pathname.replace(/^\/(\w:)/, "$1"), "--help"], {
		env,
		encoding: "utf8",
	})
	assert.equal(help.status, 0, help.stderr)
	assert.match(help.stdout, /catalog-only/)
	const invalid = spawnSync(
		process.execPath,
		[url.pathname.replace(/^\/(\w:)/, "$1"), "--unknown"],
		{ env, encoding: "utf8" }
	)
	assert.equal(invalid.status, 1)
	assert.match(invalid.stderr, /MODULE_SCHEMA_INVALID_ARGUMENTS/)
	assert.doesNotMatch(
		help.stdout + help.stderr + invalid.stdout + invalid.stderr,
		/synthetic-private-value|example\.invalid/
	)
})
