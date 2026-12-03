import assert from "node:assert/strict"
import { test } from "node:test"

import {
	parseCasAccountArguments,
	planCasAccountPasswordHistory,
	seedCasAccounts,
} from "../dist/cas-account-seed.js"

const hash = character => `${character.repeat(32)}:${character.repeat(128)}`
const historyTable = rows => ({
	columns: ["id", "user_id", "password_hash", "created_at"],
	rows,
})

test("preserves selected password history rows and precise chronology without old serial IDs", () => {
	const source = historyTable([
		["8", "selected", hash("b"), "2026-12-01 00:00:00.000002"],
		["7", "selected", hash("a"), "2026-12-01 00:00:00.000001"],
		["9", "selected", hash("b"), "2026-12-01 00:00:00.000003"],
		["10", "other", "unrelated unsupported hash", "unrelated date"],
	])
	const before = structuredClone(source)
	const planned = planCasAccountPasswordHistory(source, [
		{ userId: "selected", passwordHash: hash("b") },
	])
	assert.deepEqual([...planned.keys()], ["selected"])
	assert.deepEqual(planned.get("selected"), [
		{ passwordHash: hash("a"), createdAt: "2026-12-01 00:00:00.000001" },
		{ passwordHash: hash("b"), createdAt: "2026-12-01 00:00:00.000002" },
		{ passwordHash: hash("b"), createdAt: "2026-12-01 00:00:00.000003" },
	])
	assert.deepEqual(source, before)
})

test("adds the current password once only when absent, including accounts with no history", () => {
	const planned = planCasAccountPasswordHistory(
		historyTable([["1", "selected", hash("a"), "2026-11-01 01:02:03"]]),
		[
			{ userId: "selected", passwordHash: hash("b") },
			{ userId: "no-history", passwordHash: hash("c") },
		]
	)
	assert.deepEqual(planned.get("selected"), [
		{ passwordHash: hash("a"), createdAt: "2026-11-01 01:02:03" },
		{ passwordHash: hash("b"), createdAt: null },
	])
	assert.deepEqual(planned.get("no-history"), [{ passwordHash: hash("c"), createdAt: null }])
})

test("rejects selected malformed or duplicate history before restoring credentials", () => {
	const selected = [{ userId: "selected", passwordHash: hash("a") }]
	for (const invalid of [
		["1", "selected", null, "2026-12-01 00:00:00"],
		["1", "selected", "$2b$unsupported", "2026-12-01 00:00:00"],
		["1", "selected", hash("a"), null],
		["1", "selected", hash("a"), "2026-02-30 00:00:00"],
		["1", "selected", hash("a"), "infinity"],
		["1", "selected", hash("a"), "2026-12-01 00:00:00; SQL"],
	])
		assert.throws(() => planCasAccountPasswordHistory(historyTable([invalid]), selected), /HISTORY/)
	assert.throws(() => planCasAccountPasswordHistory(undefined, selected), /HISTORY/)
	assert.throws(
		() =>
			planCasAccountPasswordHistory(
				historyTable([
					["1", "selected", hash("a"), "2026-12-01 00:00:00"],
					["1", "selected", hash("b"), "2026-12-02 00:00:00"],
				]),
				selected
			),
		/HISTORY/
	)
})

test("account restoration needs explicit company IDs and is read-only by default", () => {
	const args = [
		"--cas-backup",
		"/backup.sql",
		"--report-file",
		"/report.json",
		"--company-id",
		"company-a",
	]
	assert.equal(parseCasAccountArguments(args).apply, false)
	assert.deepEqual(parseCasAccountArguments(args).companyIds, ["company-a"])
	assert.throws(() => parseCasAccountArguments(args.slice(0, 4)))
	assert.throws(() => parseCasAccountArguments([...args, "--apply"]))
	assert.throws(() => parseCasAccountArguments([...args, "--company-id", "company-a"]))
	assert.throws(() =>
		parseCasAccountArguments([
			"--cas-backup",
			"/same.sql",
			"--report-file",
			"/same.sql",
			"--company-id",
			"a",
		])
	)
})

test("account restoration checks the actual database before reading any backup or writing", async () => {
	const queries = []
	const client = {
		query: async statement => {
			queries.push(statement)
			return { rows: [{ name: "accounting_pos" }] }
		},
	}
	await assert.rejects(
		() =>
			seedCasAccounts(client, {
				backupPath: "/not-read",
				reportPath: "/not-written",
				companyIds: ["a"],
				apply: true,
				expectedDatabase: "invoicing",
			}),
		/no changes made/
	)
	assert.equal(queries.length, 1)
	assert.match(queries[0], /^SELECT current_database/)
})
