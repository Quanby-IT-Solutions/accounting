import assert from "node:assert/strict"
import { spawnSync } from "node:child_process"
import { readFileSync } from "node:fs"
import test from "node:test"
import { fileURLToPath } from "node:url"

import {
	HISTORICAL_MIGRATION_URL,
	inspectHistoricalSchema,
	parseHistoricalSchemaArguments,
	runHistoricalSchemaCommand,
} from "../dist/historical-schema.js"
import { adaptInvoiceTableSql } from "../dist/invoice-schema.js"

const migration = adaptInvoiceTableSql(readFileSync(HISTORICAL_MIGRATION_URL, "utf8"))
const columns = [
	...["id", "company_id", "document_type", "invoice_no", "receipt_no"].map(column_name => ({
		table_name: "sales_invoice",
		column_name,
	})),
	...[
		["sales_invoice", "record_origin", "text", false, "'system_issued'::text"],
		...[
			"source_reference",
			"source_customer_name",
			"source_customer_tin",
			"source_customer_address",
			"evidence_type",
			"document_number_key",
		].map(name => ["sales_invoice", name, "text", true, null]),
		...["historical_facts_confirmed", "historical_receivable_confirmed"].map(name => [
			"sales_invoice",
			name,
			"bool",
			false,
			"false",
		]),
		...["historical_record", "historical_facts_confirmed", "historical_payable_confirmed"].map(
			name => ["purchase_invoice", name, "bool", false, "false"]
		),
		[
			"purchase_invoice",
			"historical_buyer_vat_registration_type",
			"business_tax_regime",
			true,
			null,
		],
	].map(([table_name, column_name, udt_name, nullable, column_default]) => ({
		table_name,
		column_name,
		udt_name,
		column_default,
		udt_schema: udt_name === "business_tax_regime" ? "public" : "pg_catalog",
		is_nullable: nullable ? "YES" : "NO",
	})),
]
const indexes = [
	{
		name: "sales_document_number_key_idx",
		table_name: "sales_invoice",
		table_schema: "public",
		indisunique: true,
		indisvalid: true,
		indisready: true,
		indnkeyatts: 3,
		indnatts: 3,
		amname: "btree",
		columns: ["company_id", "document_type", "document_number_key"],
		expression: null,
		predicate: null,
	},
	{
		name: "sales_legacy_document_lookup_idx",
		table_name: "sales_invoice",
		table_schema: "public",
		indisunique: false,
		indisvalid: true,
		indisready: true,
		indnkeyatts: 2,
		indnatts: 2,
		amname: "btree",
		columns: ["company_id", null],
		predicate: null,
		expression:
			"accounting_document_number_key(COALESCE(NULLIF(btrim(invoice_no), ''::text), receipt_no))",
	},
]
const functions = [
	{
		proname: "accounting_document_number_key",
		args: "text",
		result: "text",
		lanname: "sql",
		provolatile: "i",
		proparallel: "s",
		prosecdef: false,
		prosrc: migration.match(
			/FUNCTION accounting_document_number_key\(value text\)[\s\S]*?AS \$\$([\s\S]*?)\$\$/
		)[1],
	},
	{
		proname: "protect_sales_document_number",
		args: "",
		result: "trigger",
		lanname: "plpgsql",
		provolatile: "v",
		proparallel: "u",
		prosecdef: false,
		prosrc: migration.match(
			/FUNCTION (?:public\.)?protect_sales_document_number\(\)[\s\S]*?AS \$\$([\s\S]*?)\$\$/
		)[1],
	},
]
const trigger = {
	tgenabled: "O",
	tgtype: 23,
	function_name: "protect_sales_document_number",
	function_schema: "public",
	args: "",
	columns: ["company_id", "document_type", "invoice_no", "receipt_no"],
	qual: null,
}
const ready = () => structuredClone({ columns, indexes, functions, triggers: [trigger] })
const legacy = () => ({
	columns: [...columns.slice(0, 5), { table_name: "purchase_invoice", column_name: "id" }],
	indexes: [],
	functions: [],
	triggers: [],
})

function fixture(before = ready(), { after = ready(), database = "books", failDdl = false } = {}) {
	const calls = []
	let state = before
	return {
		calls,
		client: {
			async connect() {
				calls.push({ text: "CONNECT" })
			},
			async end() {
				calls.push({ text: "END" })
			},
			async query(text, values) {
				calls.push({ text, values })
				if (text === migration) {
					if (failDdl) throw new Error("private connection and business values")
					state = after
				}
				if (text.includes("current_database()")) return { rows: [{ name: database }] }
				if (text.includes("FROM information_schema.columns")) return { rows: state.columns }
				if (text.includes("FROM pg_enum"))
					return { rows: ["vat", "non_vat", "unconfigured"].map(enumlabel => ({ enumlabel })) }
				if (text.includes("FROM pg_index")) return { rows: state.indexes }
				if (text.includes("FROM pg_proc")) return { rows: state.functions }
				if (text.includes("FROM pg_trigger")) return { rows: state.triggers }
				return { rows: [] }
			},
		},
	}
}

test("historical schema command defaults to catalog-only inspection and reports exact missing objects", async () => {
	assert.deepEqual(parseHistoricalSchemaArguments([]), {
		help: false,
		apply: false,
		expectedDatabase: undefined,
	})
	const { client, calls } = fixture(legacy())
	const result = await runHistoricalSchemaCommand(client)
	assert.equal(result.status, "missing")
	assert.equal(result.applied, false)
	assert.equal(result.missing.filter(name => !name.includes(":")).length, 13)
	assert.ok(result.missing.includes("sales_invoice.record_origin"))
	assert.ok(result.missing.includes("trigger:sales_document_number_guard"))
	assert.equal(calls[0].text, "CONNECT")
	assert.equal(calls.at(-1).text, "END")
	for (const { text } of calls.slice(1, -1)) {
		assert.match(text.trim(), /^SELECT /)
		assert.doesNotMatch(text, /FROM (?:public\.)?(?:sales_invoice|purchase_invoice)\b/)
	}
})

test("apply locks and applies exactly the reviewed file in one transaction, then verifies before commit", async () => {
	const { client, calls } = fixture(legacy())
	assert.deepEqual(
		await runHistoricalSchemaCommand(client, { apply: true, expectedDatabase: "books" }),
		{
			status: "ready",
			missing: [],
			incompatible: [],
			stale: [],
			applied: true,
		}
	)
	const texts = calls.map(call => call.text)
	assert.equal(texts.filter(text => text === "BEGIN").length, 1)
	assert.equal(texts.filter(text => text === "COMMIT").length, 1)
	assert.equal(texts.filter(text => text === migration).length, 1)
	assert.ok(texts.indexOf("SET LOCAL lock_timeout = '3s'") > texts.indexOf("BEGIN"))
	assert.ok(texts.includes("SET LOCAL statement_timeout = '30s'"))
	assert.ok(texts.includes("SET LOCAL search_path = public, pg_catalog"))
	const advisory = calls.find(call => call.text.includes("pg_advisory_xact_lock"))
	assert.deepEqual(advisory.values, ["accounting:20261105140000_historical_transaction_capture"])
	assert.ok(
		texts.indexOf(migration) >
			texts.indexOf(
				"LOCK TABLE public.sales_invoice, public.purchase_invoice IN ACCESS EXCLUSIVE MODE"
			)
	)
	assert.match(texts.at(-3), /FROM pg_trigger/)
	assert.equal(texts.at(-2), "COMMIT")
	assert.equal(texts.at(-1), "END")
	assert.doesNotMatch(
		migration.replace(/--[^\n]*/g, ""),
		/\b(?:TRUNCATE|DELETE|UPDATE\s+sales_invoice\s+SET|INSERT\s+INTO)\b/i
	)
})

test("ready schema retries skip DDL and target mismatch stops before any transaction or schema operation", async () => {
	const { client, calls } = fixture()
	assert.equal(
		(await runHistoricalSchemaCommand(client, { apply: true, expectedDatabase: "books" })).applied,
		false
	)
	assert.ok(!calls.some(call => call.text === migration))
	const wrong = fixture()
	await assert.rejects(
		runHistoricalSchemaCommand(wrong.client, { apply: true, expectedDatabase: "other" }),
		{ code: "HISTORICAL_SCHEMA_UNEXPECTED_DATABASE" }
	)
	assert.deepEqual(
		wrong.calls.map(call => call.text),
		["CONNECT", "SELECT current_database() AS name", "END"]
	)
})

test("arguments require explicit apply target and reject unknown flags without a connection", () => {
	for (const args of [
		["--apply"],
		["--reset"],
		["--apply", "--apply"],
		["--expected-database", "books;DROP"],
		["--help", "--apply"],
	])
		assert.throws(() => parseHistoricalSchemaArguments(args), /HISTORICAL_SCHEMA_/)
	assert.deepEqual(parseHistoricalSchemaArguments(["--expected-database", "books", "--apply"]), {
		help: false,
		apply: true,
		expectedDatabase: "books",
	})
})

test("incompatible column type/default/nullability or named index fails closed without DDL", async () => {
	for (const mutate of [
		state => {
			state.columns[5].udt_name = "int4"
		},
		state => {
			state.columns[5].is_nullable = "YES"
		},
		state => {
			state.columns[5].column_default = "'historical'::text"
		},
		state => {
			state.indexes[0].indisunique = false
		},
		state => {
			state.indexes[0].predicate = "company_id IS NOT NULL"
		},
		state => {
			state.indexes[1].expression = "lower(invoice_no)"
		},
		state => {
			state.indexes[0].table_schema = "foreign_schema"
		},
	]) {
		const state = ready()
		mutate(state)
		const { client, calls } = fixture(state)
		await assert.rejects(
			runHistoricalSchemaCommand(client, { apply: true, expectedDatabase: "books" }),
			{ code: "HISTORICAL_SCHEMA_INCOMPATIBLE" }
		)
		assert.ok(calls.some(call => call.text === "ROLLBACK"))
		assert.ok(!calls.some(call => call.text === migration || call.text === "COMMIT"))
	}
})

test("inspection rejects stale number functions and disabled/wrong trigger definitions", async () => {
	for (const mutate of [
		state => {
			state.functions[1].prosecdef = true
		},
		state => {
			state.triggers[0].tgenabled = "D"
		},
		state => {
			state.triggers[0].tgtype = 19
		},
		state => {
			state.triggers[0].columns = ["invoice_no"]
		},
	]) {
		const state = ready()
		mutate(state)
		const { client } = fixture(state)
		const result = await inspectHistoricalSchema(client)
		assert.equal(result.status, "missing")
		assert.equal(result.stale.length, 1)
	}
})

test("stale immutable number function with an existing lookup index requires separate maintenance and executes no DDL", async () => {
	const state = ready()
	state.functions[0].prosrc = "SELECT value"
	const inspection = await inspectHistoricalSchema(fixture(state).client)
	assert.equal(inspection.status, "incompatible")
	assert.ok(
		inspection.incompatible.includes("dependency:stale_number_function_with_existing_lookup_index")
	)
	const { client, calls } = fixture(state)
	await assert.rejects(
		runHistoricalSchemaCommand(client, { apply: true, expectedDatabase: "books" }),
		{ code: "HISTORICAL_SCHEMA_STALE_NUMBER_FUNCTION_WITH_INDEX" }
	)
	assert.ok(calls.some(call => call.text === "ROLLBACK"))
	assert.ok(!calls.some(call => call.text === migration || call.text === "COMMIT"))
})

test("DDL failure and failed verification roll back and never expose private underlying error text", async () => {
	for (const options of [{ failDdl: true }, { after: legacy() }]) {
		const { client, calls } = fixture(legacy(), options)
		await assert.rejects(
			runHistoricalSchemaCommand(client, { apply: true, expectedDatabase: "books" }),
			error => {
				assert.match(error.code, /^HISTORICAL_SCHEMA_(COMMAND_FAILED|VERIFICATION_FAILED)$/)
				assert.doesNotMatch(error.message, /private|business/)
				return true
			}
		)
		assert.ok(calls.some(call => call.text === "ROLLBACK"))
		assert.ok(!calls.some(call => call.text === "COMMIT"))
		assert.equal(calls.at(-1).text, "END")
	}
})

test("CLI help and rejected apply print no connection credentials and never connect", () => {
	const command = fileURLToPath(new URL("../dist/historical-schema-command.js", import.meta.url))
	const env = {
		...process.env,
		DATABASE_URL: "postgresql://private_user:private_password@unreachable.example/private_database",
	}
	const help = spawnSync(process.execPath, [command, "--help"], { encoding: "utf8", env })
	assert.equal(help.status, 0)
	assert.match(help.stdout, /Defaults to catalog-only inspection/)
	const rejected = spawnSync(process.execPath, [command, "--apply"], { encoding: "utf8", env })
	assert.equal(rejected.status, 1)
	assert.equal(rejected.stderr.trim(), "HISTORICAL_SCHEMA_EXPECTED_DATABASE_REQUIRED")
	assert.doesNotMatch(
		help.stdout + help.stderr + rejected.stdout + rejected.stderr,
		/private_user|private_password|unreachable\.example|private_database/
	)
})
