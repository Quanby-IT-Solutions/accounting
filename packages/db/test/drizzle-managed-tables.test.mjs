import assert from "node:assert/strict"
import { readdirSync, readFileSync } from "node:fs"
import { createRequire } from "node:module"
import { dirname, join, resolve } from "node:path"
import test from "node:test"
import { fileURLToPath } from "node:url"
import vm from "node:vm"

import * as schemaPushFilters from "../dist/schema-push-filters.js"
import * as schema from "../dist/schema.js"

const directory = dirname(fileURLToPath(import.meta.url))
const dbRequire = createRequire(resolve(directory, "../package.json"))
const ts = createRequire(resolve(directory, "../../../package.json"))("typescript")
const { is } = dbRequire("drizzle-orm")
const { PgTable, getTableConfig } = dbRequire("drizzle-orm/pg-core")

function actualConfig() {
	// Run the actual emitted configuration while stubbing dotenv and connection
	// resolution. No local environment file or application connection is read.
	const compiled = ts.transpileModule(
		readFileSync(resolve(directory, "../drizzle.config.ts"), "utf8"),
		{ compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }
	).outputText
	const module = { exports: {} }
	vm.runInNewContext(compiled, {
		module,
		exports: module.exports,
		process: { env: { DATABASE_URL: "postgresql://synthetic.test/config" } },
		require(name) {
			if (name === "dotenv/config") return {}
			if (name === "drizzle-kit") return { defineConfig: value => value }
			if (name === "./src/schema-push-filters.js") return schemaPushFilters
			if (name === "./src/connection-options.js")
				return {
					databaseConnectionOptions: () => ({
						connectionString: "postgresql://synthetic.test/config",
						ssl: false,
					}),
				}
			throw new Error(`Unexpected configuration dependency: ${name}`)
		},
	})
	return module.exports.default
}

function installedEntityFilter() {
	// Test the installed Kit's actual negative-glob handling rather than reimplement
	// minimatch semantics. Internal chunk filenames can change between Kit versions.
	const kitDirectory = dirname(dbRequire.resolve("drizzle-kit"))
	for (const filename of readdirSync(kitDirectory).filter(name =>
		/^pull-utils-.*\.js$/.test(name)
	)) {
		const helper = dbRequire(join(kitDirectory, filename))
		if (typeof helper.prepareEntityFilter === "function") return helper.prepareEntityFilter
	}
	throw new Error("Installed Drizzle Kit table-filter implementation was not found")
}

const legacyInvoiceTables = [
	"ap_invoices",
	"ap_invoice_lines",
	"ar_invoices",
	"ar_invoice_lines",
	"ar_payments",
	"ar_credit_memos",
]

test("schema push excludes exactly the separately managed mirror tables using installed Kit semantics", () => {
	const config = actualConfig()
	assert.deepEqual(Array.from(config.tablesFilter), [
		"!storage_mirror_schema",
		"!storage_mirror_nodes",
		"!storage_mirror_generations",
		"!storage_mirror_current",
		...legacyInvoiceTables.map(name => `!${name}`),
	])
	const filter = installedEntityFilter()(
		"postgresql",
		{ tables: Array.from(config.tablesFilter), schemas: Array.from(config.schemaFilter) },
		[]
	)
	for (const name of [
		"storage_mirror_schema",
		"storage_mirror_nodes",
		"storage_mirror_generations",
		"storage_mirror_current",
	])
		assert.equal(filter({ type: "table", schema: "public", name }), false, name)
	for (const name of [
		"storage_mirror_schema_backup",
		"storage_mirror_generations_archive",
		"storage_mirror_current2",
		"unrelated_business_table",
	])
		assert.equal(filter({ type: "table", schema: "public", name }), true, name)
	assert.equal(filter({ type: "table", schema: "other_schema", name: "users" }), false)
})

test("schema push never manages (or drops) the preserved legacy invoice tables", () => {
	const config = actualConfig()
	const filter = installedEntityFilter()(
		"postgresql",
		{ tables: Array.from(config.tablesFilter), schemas: Array.from(config.schemaFilter) },
		[]
	)
	assert.deepEqual([...schemaPushFilters.LEGACY_INVOICE_TABLES], legacyInvoiceTables)
	for (const name of legacyInvoiceTables)
		assert.equal(filter({ type: "table", schema: "public", name }), false, name)
	// Canonical invoice/payment tables stay fully managed by push.
	for (const name of [
		"sales_invoice",
		"sales_invoice_line",
		"purchase_invoice",
		"purchase_invoice_line",
		"sales_payments",
		"ap_vouchers",
		"ap_invoices_archive",
	])
		assert.equal(filter({ type: "table", schema: "public", name }), true, name)
	// None of the excluded legacy tables is declared by the push schema.
	const declared = new Set(
		Object.values(schema)
			.filter(value => is(value, PgTable))
			.map(table => getTableConfig(table).name)
	)
	for (const name of legacyInvoiceTables) assert.equal(declared.has(name), false, name)
})

test("all ordinary application tables remain managed after the exact exclusions", () => {
	const config = actualConfig()
	const filter = installedEntityFilter()(
		"postgresql",
		{ tables: Array.from(config.tablesFilter), schemas: Array.from(config.schemaFilter) },
		[]
	)
	const tables = Object.values(schema).filter(value => is(value, PgTable))
	assert.ok(tables.length > 20)
	for (const table of tables) {
		const configured = getTableConfig(table)
		assert.equal(
			filter({ type: "table", schema: configured.schema || "public", name: configured.name }),
			true,
			configured.name
		)
	}
})
