import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import test from "node:test"

import { AUTH_REPAIR_SQL_URL, parseAuthRepairArgs, repairAuthSchema } from "../dist/repair-auth.js"

const legacy = [
	{ column_name: "id", data_type: "integer" },
	{ column_name: "secret", data_type: "text" },
	{ column_name: "backup_codes", data_type: "text" },
	{ column_name: "user_id", data_type: "text" },
]
const required = [
	{ column_name: "verified", data_type: "boolean" },
	{ column_name: "failed_verification_count", data_type: "integer" },
	{ column_name: "locked_until", data_type: "timestamp without time zone" },
]

function fixture(rows = legacy, failQuery = () => false) {
	const calls = []
	const failure = new Error("Simulated query failure")
	const client = {
		async connect() {
			calls.push({ action: "connect" })
		},
		async query(text, values) {
			calls.push({ action: "query", text, values })
			if (failQuery(text)) throw failure
			return { rows }
		},
		async end() {
			calls.push({ action: "end" })
		},
	}
	return { client, calls, failure }
}

test("auth repair defaults to a catalog-only dry run and always closes its connection", async () => {
	const { client, calls } = fixture()
	const result = await repairAuthSchema(client)
	assert.deepEqual(result, {
		status: "dry-run",
		table: "public.two_factors",
		missingColumns: ["verified", "failed_verification_count", "locked_until"],
	})
	assert.deepEqual(
		calls.map(call => call.action),
		["connect", "query", "end"]
	)
	assert.match(calls[1].text, /SELECT column_name, data_type\s+FROM information_schema\.columns/)
	assert.deepEqual(calls[1].values, ["public", "two_factors"])
})

test("auth repair applies exactly the reviewed three-column SQL after approving on the same client", async () => {
	const { client, calls } = fixture([...legacy, required[0]])
	assert.deepEqual(await repairAuthSchema(client, true), {
		status: "applied",
		table: "public.two_factors",
		addedColumns: ["failed_verification_count", "locked_until"],
	})
	assert.deepEqual(
		calls.map(call => call.action),
		["connect", "query", "query", "query", "end"]
	)
	assert.equal(calls[2].text, "SELECT set_config('app.approve_auth_schema', 'true', false)")
	const sql = readFileSync(AUTH_REPAIR_SQL_URL, "utf8")
	assert.equal(calls[3].text, sql)
	const statements = sql.replace(/--[^\n]*/g, "")
	assert.match(statements, /BEGIN;/)
	assert.match(statements, /SET LOCAL lock_timeout = '3s'/)
	assert.match(statements, /SET LOCAL statement_timeout = '15s'/)
	assert.match(statements, /ALTER TABLE public\.two_factors/)
	assert.equal((statements.match(/ADD COLUMN IF NOT EXISTS/g) ?? []).length, 3)
	assert.doesNotMatch(statements, /\b(?:DROP|DELETE|TRUNCATE|UPDATE|INSERT)\b/i)
	assert.match(statements, /COMMIT;\s*$/)
})

test("auth repair avoids DDL when all required fields already have compatible types", async () => {
	const { client, calls } = fixture([...legacy, ...required])
	assert.deepEqual(await repairAuthSchema(client, true), {
		status: "already-compatible",
		table: "public.two_factors",
		missingColumns: [],
	})
	assert.deepEqual(
		calls.map(call => call.action),
		["connect", "query", "end"]
	)
})

test("auth repair refuses missing tables, legacy fields, and incompatible new field types before approval or DDL", async () => {
	for (const [rows, code] of [
		[[], "AUTH_TABLE_MISSING_OR_INACCESSIBLE"],
		[legacy.filter(column => column.column_name !== "secret"), "AUTH_LEGACY_COLUMNS_MISSING"],
		[legacy.filter(column => column.column_name !== "user_id"), "AUTH_LEGACY_COLUMNS_MISSING"],
		...required.map(column => [
			[...legacy, { ...column, data_type: "text" }],
			"AUTH_COLUMN_TYPE_INCOMPATIBLE",
		]),
	]) {
		const { client, calls } = fixture(rows)
		await assert.rejects(repairAuthSchema(client, true), { code })
		assert.equal(calls.filter(call => call.action === "query").length, 2)
		assert.equal(calls.at(-2).text, "ROLLBACK")
		assert.equal(calls.at(-1).action, "end")
		assert.equal(
			calls.some(call => /set_config|ALTER TABLE/.test(call.text ?? "")),
			false
		)
	}
})

test("auth repair rolls back failed approval or DDL and preserves the original error while closing", async () => {
	for (const pattern of [/set_config/, /ALTER TABLE/]) {
		const { client, calls, failure } = fixture(legacy, text => pattern.test(text))
		await assert.rejects(repairAuthSchema(client, true), error => error === failure)
		assert.equal(calls.at(-2).text, "ROLLBACK")
		assert.equal(calls.at(-1).action, "end")
	}
	const { client, calls, failure } = fixture(legacy, text => /ALTER TABLE|ROLLBACK/.test(text))
	client.end = async () => {
		calls.push({ action: "end" })
		throw new Error("Simulated close failure")
	}
	await assert.rejects(repairAuthSchema(client, true), error => error === failure)
	assert.equal(calls.at(-1).action, "end")
})

test("auth repair closes even when connecting fails and does not try issuing SQL", async () => {
	const { client, calls, failure } = fixture()
	client.connect = async () => {
		calls.push({ action: "connect" })
		throw failure
	}
	await assert.rejects(repairAuthSchema(client, true), error => error === failure)
	assert.deepEqual(
		calls.map(call => call.action),
		["connect", "end"]
	)
})

test("only an explicit apply argument enables repair", () => {
	assert.deepEqual(parseAuthRepairArgs([]), { apply: false, help: false })
	assert.deepEqual(parseAuthRepairArgs(["--apply"]), { apply: true, help: false })
	assert.deepEqual(parseAuthRepairArgs(["--help"]), { apply: false, help: true })
	for (const args of [["--force"], ["apply"], ["--apply", "--force"], ["--apply", "--apply"]]) {
		assert.throws(() => parseAuthRepairArgs(args), { code: "INVALID_REPAIR_ARGUMENTS" })
	}
})
