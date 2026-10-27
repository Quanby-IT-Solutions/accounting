import assert from "node:assert/strict"
import { spawnSync } from "node:child_process"
import { readFileSync } from "node:fs"
import test from "node:test"
import { fileURLToPath } from "node:url"

import {
	COMPANY_PROFILE_REPAIR_SQL_URLS,
	parseCompanyProfileRepairArgs,
	repairCompanyProfileSchema,
} from "../dist/repair-company-profile.js"

const legacy = [
	"id",
	"legal_name",
	"trade_name",
	"tin",
	"branch_code",
	"business_address",
	"registered_email",
	"registered_phone",
].map(column_name => ({ column_name, data_type: "text" }))

const required = [
	["tin_issuance_date", "date"],
	["registering_office", "text"],
	["taxpayer_type", "text"],
	["psic_code", "text"],
	["business_registration_category", "text"],
	["business_registration_date", "date"],
	["registered_tax_types", "jsonb"],
].map(([column_name, data_type]) => ({ column_name, data_type }))

const compatible = [...legacy, ...required]
const requiredNames = required.map(column => column.column_name)
const isCatalogQuery = text => /FROM information_schema\.columns/.test(text)

function fixture(snapshots = [legacy, legacy, compatible], failQuery = () => false) {
	const calls = []
	const failure = new Error("Simulated query failure with private values")
	let snapshotIndex = 0
	const client = {
		async connect() {
			calls.push({ action: "connect" })
		},
		async query(text, values) {
			calls.push({ action: "query", text, values })
			if (failQuery(text)) throw failure
			return {
				rows: isCatalogQuery(text)
					? snapshots[Math.min(snapshotIndex++, snapshots.length - 1)]
					: [],
			}
		},
		async end() {
			calls.push({ action: "end" })
		},
	}
	return { client, calls, failure }
}

test("company profile repair defaults to catalog-only inspection and closes its connection", async () => {
	const { client, calls } = fixture()
	assert.deepEqual(await repairCompanyProfileSchema(client), {
		status: "dry-run",
		table: "public.companies",
		missingColumns: requiredNames,
	})
	assert.deepEqual(
		calls.map(call => call.action),
		["connect", "query", "end"]
	)
	assert.match(calls[1].text, /SELECT column_name, data_type\s+FROM information_schema\.columns/)
	assert.deepEqual(calls[1].values, ["public", "companies"])
	assert.doesNotMatch(calls[1].text, /SELECT.*FROM (?:public\.)?companies/i)
})

test("company profile repair applies exactly two fixed additive SQL files under one bounded transaction", async () => {
	const partial = [...legacy, required[0]]
	const { client, calls } = fixture([partial, partial, compatible])
	assert.deepEqual(await repairCompanyProfileSchema(client, true), {
		status: "applied",
		table: "public.companies",
		addedColumns: requiredNames.slice(1),
	})
	const queries = calls.filter(call => call.action === "query")
	assert.equal(queries[1].text, "BEGIN")
	assert.equal(queries[2].text, "SET LOCAL lock_timeout = '3s'")
	assert.equal(queries[3].text, "SET LOCAL statement_timeout = '15s'")
	assert.equal(queries[4].text, "SET LOCAL search_path = pg_catalog, public")
	assert.equal(queries[5].text, "LOCK TABLE public.companies IN ACCESS EXCLUSIVE MODE")
	assert.ok(isCatalogQuery(queries[6].text))
	assert.equal(COMPANY_PROFILE_REPAIR_SQL_URLS.length, 2)
	const reviewedSql = COMPANY_PROFILE_REPAIR_SQL_URLS.map(url => readFileSync(url, "utf8"))
	assert.deepEqual(
		queries.slice(7, 9).map(query => query.text),
		reviewedSql
	)
	assert.ok(isCatalogQuery(queries[9].text))
	assert.equal(queries[10].text, "COMMIT")
	assert.equal(calls.at(-1).action, "end")
	const statements = reviewedSql.join("\n").replace(/--[^\n]*/g, "")
	assert.equal((statements.match(/ADD COLUMN IF NOT EXISTS/g) ?? []).length, 7)
	assert.doesNotMatch(statements, /\b(?:DROP|DELETE|TRUNCATE|UPDATE|INSERT)\b/i)
	assert.equal(queries.filter(query => query.text === "BEGIN").length, 1)
	assert.equal(queries.filter(query => query.text === "COMMIT").length, 1)
})

test("company profile repair skips transaction and DDL when all seven columns already match", async () => {
	for (const apply of [false, true]) {
		const { client, calls } = fixture([compatible])
		assert.deepEqual(await repairCompanyProfileSchema(client, apply), {
			status: apply ? "already-compatible" : "dry-run",
			table: "public.companies",
			missingColumns: [],
		})
		assert.deepEqual(
			calls.map(call => call.action),
			["connect", "query", "end"]
		)
	}
})

test("company profile repair rechecks under the table lock and skips DDL after a concurrent repair", async () => {
	const { client, calls } = fixture([legacy, compatible])
	assert.deepEqual(await repairCompanyProfileSchema(client, true), {
		status: "already-compatible",
		table: "public.companies",
		missingColumns: [],
	})
	const queries = calls.filter(call => call.action === "query")
	assert.equal(queries.filter(query => isCatalogQuery(query.text)).length, 2)
	assert.equal(
		queries.some(query => /ALTER TABLE/.test(query.text)),
		false
	)
	assert.equal(queries.at(-1).text, "COMMIT")
})

test("company profile repair refuses absent tables, missing legacy fields, and incompatible COR column types before DDL", async () => {
	for (const [rows, code] of [
		[[], "COMPANY_PROFILE_TABLE_MISSING_OR_INACCESSIBLE"],
		...legacy.map(column => [
			legacy.filter(other => other.column_name !== column.column_name),
			"COMPANY_PROFILE_LEGACY_COLUMNS_MISSING",
		]),
		...required.map(column => [
			[...legacy, { ...column, data_type: column.data_type === "text" ? "integer" : "text" }],
			"COMPANY_PROFILE_COLUMN_TYPE_INCOMPATIBLE",
		]),
	]) {
		const { client, calls } = fixture([rows])
		await assert.rejects(repairCompanyProfileSchema(client, true), { code })
		assert.deepEqual(
			calls.map(call => call.action),
			["connect", "query", "end"]
		)
	}
})

test("company profile repair rejects incompatible schema changes discovered after locking", async () => {
	const incompatible = [...legacy, { column_name: "registered_tax_types", data_type: "text" }]
	const { client, calls } = fixture([legacy, incompatible])
	await assert.rejects(repairCompanyProfileSchema(client, true), {
		code: "COMPANY_PROFILE_COLUMN_TYPE_INCOMPATIBLE",
	})
	assert.equal(
		calls.some(call => /ALTER TABLE/.test(call.text ?? "")),
		false
	)
	assert.equal(calls.at(-2).text, "ROLLBACK")
	assert.equal(calls.at(-1).action, "end")
})

test("company profile repair rolls back failed settings, lock, DDL, verification, and commit", async () => {
	for (const pattern of [/SET LOCAL lock_timeout/, /LOCK TABLE/, /ALTER TABLE/, /^COMMIT$/]) {
		const { client, calls, failure } = fixture(undefined, text => pattern.test(text))
		await assert.rejects(repairCompanyProfileSchema(client, true), error => error === failure)
		assert.equal(calls.at(-2).text, "ROLLBACK")
		assert.equal(calls.at(-1).action, "end")
	}
	const { client, calls } = fixture([legacy, legacy, legacy])
	await assert.rejects(repairCompanyProfileSchema(client, true), {
		code: "COMPANY_PROFILE_REPAIR_VERIFICATION_FAILED",
	})
	assert.equal(calls.at(-2).text, "ROLLBACK")
	assert.equal(calls.at(-1).action, "end")
	assert.equal(
		calls.some(call => call.text === "COMMIT"),
		false
	)
})

test("company profile repair preserves its original error when rollback and close also fail", async () => {
	const { client, calls, failure } = fixture(undefined, text => /ALTER TABLE|ROLLBACK/.test(text))
	client.end = async () => {
		calls.push({ action: "end" })
		throw new Error("Close failure")
	}
	await assert.rejects(repairCompanyProfileSchema(client, true), error => error === failure)
	assert.equal(calls.at(-1).action, "end")
})

test("company profile repair closes after a failed connection without issuing SQL", async () => {
	const { client, calls, failure } = fixture()
	client.connect = async () => {
		calls.push({ action: "connect" })
		throw failure
	}
	await assert.rejects(repairCompanyProfileSchema(client, true), error => error === failure)
	assert.deepEqual(
		calls.map(call => call.action),
		["connect", "end"]
	)
})

test("only a single explicit apply argument enables company profile repair", () => {
	assert.deepEqual(parseCompanyProfileRepairArgs([]), { apply: false, help: false })
	assert.deepEqual(parseCompanyProfileRepairArgs(["--apply"]), { apply: true, help: false })
	assert.deepEqual(parseCompanyProfileRepairArgs(["--help"]), { apply: false, help: true })
	for (const args of [["--force"], ["apply"], ["--apply", "--help"], ["--apply", "--apply"]]) {
		assert.throws(() => parseCompanyProfileRepairArgs(args), { code: "INVALID_REPAIR_ARGUMENTS" })
	}
})

test("company profile CLI help never connects and configuration failures never expose URL credentials", () => {
	const cli = fileURLToPath(new URL("../dist/repair-company-profile.js", import.meta.url))
	const environment = {
		...process.env,
		DATABASE_URL: "postgresql://private-user:private-secret@bad-host:invalid-port/private-db",
		DOTENV_CONFIG_PATH: "/nonexistent-company-profile-repair.env",
	}
	const help = spawnSync(process.execPath, [cli, "--help"], { env: environment, encoding: "utf8" })
	assert.equal(help.status, 0)
	assert.match(help.stdout, /repair:company-profile/)
	assert.equal(help.stderr, "")
	const failure = spawnSync(process.execPath, [cli], { env: environment, encoding: "utf8" })
	assert.equal(failure.status, 1)
	assert.equal(failure.stdout, "")
	assert.equal(
		failure.stderr.trim(),
		"Company Profile schema repair failed (COMPANY_PROFILE_REPAIR_FAILED)."
	)
	assert.doesNotMatch(failure.stderr, /private-user|private-secret|bad-host|private-db|postgresql:/)
})
