import assert from "node:assert/strict"
import { readdirSync, readFileSync } from "node:fs"
import { createRequire } from "node:module"
import { dirname, join, resolve } from "node:path"
import test from "node:test"
import { fileURLToPath } from "node:url"
import vm from "node:vm"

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

test("schema push excludes exactly the separately managed mirror tables using installed Kit semantics", () => {
	const config = actualConfig()
	assert.deepEqual(Array.from(config.tablesFilter), [
		"!storage_mirror_schema",
		"!storage_mirror_nodes",
		"!storage_mirror_generations",
		"!storage_mirror_current",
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
