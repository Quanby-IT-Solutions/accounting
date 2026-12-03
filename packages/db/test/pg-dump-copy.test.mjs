import assert from "node:assert/strict"
import { access, mkdtemp, rm, writeFile } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { test } from "node:test"

import { inspectDumpTables, readDumpTables } from "../dist/pg-dump-copy.js"

async function fixture(t, content) {
	const directory = await mkdtemp(join(tmpdir(), "qei-copy-test-"))
	t.after(() => rm(directory, { recursive: true, force: true }))
	const file = join(directory, "backup.sql")
	await writeFile(file, content)
	return { file, directory }
}

const block = (table, columns, rows) =>
	`COPY public.${table} (${columns}) FROM stdin;\n${rows.join("\n")}\n\\.\n`

test("reads requested public COPY tables, preserving mixed-case quoted column names and empty tables", async t => {
	const { file } = await fixture(
		t,
		block('"users"', 'id, "isAdmin", "a""b"', ["person\tt\tvalue"]) +
			block("unused", "id", ["9"]) +
			"COPY public.sales_invoice (id) FROM stdin;\n\\.\n"
	)
	const result = await readDumpTables(file, new Set(["users", "sales_invoice"]))
	assert.deepEqual([...result.keys()], ["users", "sales_invoice"])
	assert.deepEqual(result.get("users"), {
		columns: ["id", "isAdmin", 'a"b'],
		rows: [["person", "t", "value"]],
	})
	assert.deepEqual(result.get("sales_invoice"), { columns: ["id"], rows: [] })
	const inventory = await inspectDumpTables(file)
	assert.equal(inventory.get("unused").rowCount, 1)
	assert.equal(inventory.get("sales_invoice").rowCount, 0)
})

test("distinguishes COPY nulls, literal null markers, empty strings and bytea input text", async t => {
	const { file } = await fixture(t, block("items", "a,b,c,d", [String.raw`\N	\\N		\\x255044462d`]))
	assert.deepEqual((await readDumpTables(file)).get("items").rows, [
		[null, String.raw`\N`, "", String.raw`\x255044462d`],
	])
})

test("decodes controls, escaped delimiters, unknown escapes and UTF-8 byte sequences exactly once", async t => {
	const raw = [
		String.raw`a\tb\nc\rd\bf\fv\v\\end`,
		String.raw`\303\251`,
		String.raw`\xC3\xA9`,
		"left\\\tright",
		String.raw`\q`,
		String.raw`\\.`,
	].join("\t")
	const { file } = await fixture(t, block("items", "a,b,c,d,e,f", [raw]))
	assert.deepEqual((await readDumpTables(file)).get("items").rows[0], [
		"a\tb\nc\rd\bf\fv\v\\end",
		"é",
		"é",
		"left\tright",
		"q",
		String.raw`\.`,
	])
})

test("handles UTF-8 across file chunks and CRLF without changing data", async t => {
	const value = "漢".repeat(30000) + "é"
	const { file } = await fixture(t, block("items", "value", [value]).replaceAll("\n", "\r\n"))
	assert.equal((await readDumpTables(file)).get("items").rows[0][0], value)
})

test("preserves an unknown escaped Unicode code point without splitting its surrogate pair", async t => {
	const { file } = await fixture(t, block("items", "value", ["\\🚀"]))
	assert.equal((await readDumpTables(file)).get("items").rows[0][0], "🚀")
})

test("does not interpret SQL-looking COPY row values as another table", async t => {
	const { file } = await fixture(
		t,
		block("items", "value", [
			"COPY public.fake (id) FROM stdin;",
			"DROP DATABASE invoicing;",
			String.raw`\\.`,
		])
	)
	const result = await readDumpTables(file)
	assert.deepEqual([...result.keys()], ["items"])
	assert.equal(result.get("items").rows.length, 3)
})

test("ignores apparent COPY headers in SQL comments, string literals and dollar-quoted functions", async t => {
	const hidden = "COPY public.fake (id) FROM stdin;\n42\n\\.\n"
	const { file } = await fixture(
		t,
		`-- harmless\n/* nested /* comment */\n${hidden}*/\nCREATE FUNCTION f() RETURNS void LANGUAGE plpgsql AS $body$\n${hidden}$body$;\nSELECT '\n${hidden}';\n` +
			block("items", "id", ["1"])
	)
	assert.deepEqual([...(await readDumpTables(file)).keys()], ["items"])
})

test("never executes SQL, shell metacommands or executable COPY statements", async t => {
	const { file, directory } = await fixture(t, "")
	const marker = join(directory, "must-not-exist")
	await writeFile(
		file,
		`\\! touch ${marker}\nDROP DATABASE invoicing;\nSELECT pg_catalog.set_config('search_path', '', false);\n` +
			block("items", "id", ["1"])
	)
	assert.equal((await readDumpTables(file)).get("items").rows[0][0], "1")
	await assert.rejects(access(marker))
	await writeFile(file, `COPY public.items FROM PROGRAM 'touch ${marker}';\n`)
	await assert.rejects(readDumpTables(file), { code: "UNSUPPORTED_COPY_HEADER" })
	await assert.rejects(access(marker))
})

for (const [label, content, code] of [
	[
		"duplicate tables",
		block("items", "id", ["1"]) + block('"items"', "id", ["2"]),
		"DUPLICATE_COPY_TABLE",
	],
	["duplicate columns", block("items", 'id,"id"', ["1\t2"]), "INVALID_COPY_COLUMNS"],
	["missing fields", block("items", "id,value", ["1"]), "COPY_COLUMN_COUNT_MISMATCH"],
	["extra fields", block("items", "id", ["1\t2"]), "COPY_COLUMN_COUNT_MISMATCH"],
	["truncated COPY data", "COPY public.items (id) FROM stdin;\n1\n", "UNTERMINATED_COPY_DATA"],
	[
		"truncated escape",
		"COPY public.items (id) FROM stdin;\nvalue\\\n\\.\n",
		"TRUNCATED_COPY_ESCAPE",
	],
	["invalid decoded UTF-8", block("items", "id", [String.raw`\377`]), "INVALID_COPY_UTF8"],
	["invalid decoded NUL", block("items", "id", [String.raw`\000`]), "INVALID_COPY_TEXT"],
	["invalid octal byte", block("items", "id", [String.raw`\777`]), "INVALID_COPY_BYTE"],
	["unsupported schema", "COPY other.items (id) FROM stdin;\n1\n\\.\n", "UNSUPPORTED_COPY_SCHEMA"],
	["unqualified schema", "COPY items (id) FROM stdin;\n1\n\\.\n", "UNSUPPORTED_COPY_HEADER"],
	["unclosed SQL body", "CREATE FUNCTION f() RETURNS void AS $$\n", "UNTERMINATED_SQL_LITERAL"],
])
	test(`fails closed on ${label}`, async t => {
		const { file } = await fixture(t, content)
		await assert.rejects(readDumpTables(file), { code })
	})

test("does not allow skipped malformed tables or duplicate sections to shift selected table ownership", async t => {
	const { file } = await fixture(
		t,
		block("skipped", "id,value", ["1"]) + block("items", "id", ["2"])
	)
	await assert.rejects(readDumpTables(file, new Set(["items"])), {
		code: "COPY_COLUMN_COUNT_MISMATCH",
	})
})
