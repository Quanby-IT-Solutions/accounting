import assert from "node:assert/strict"
import { spawnSync } from "node:child_process"
import { readFileSync } from "node:fs"
import test from "node:test"
import { fileURLToPath } from "node:url"

import {
	parseLegacyAddressRepairArgs,
	repairLegacyAddresses,
} from "../dist/repair-legacy-addresses.js"

const legacyAddressFingerprint = "f653184a42eb3691f99f9dd6e9141aa0be95bda1c7b9494b787418146ac1782a"
const targets = [
	["companies", "business_address"],
	["companies", "pos_supplier_address"],
	["system_provider_profile", "pos_supplier_address"],
	["branches", "address"],
	["receipt_templates", "seller_address"],
	["bir_form_records", "form_data.registeredAddress"],
	["bir_form_records", "form_data.taxpayer.registeredAddress"],
]
const keys = targets.map(([table, field]) => `${table}.${field}`)
const counts = values => Object.fromEntries(keys.map((key, index) => [key, values[index] ?? 0]))
const zeroCounts = counts([])
const isUpdate = text => /WITH candidates AS MATERIALIZED/.test(text)
const isHistoryCount = text => /record\.status <> 'draft'/.test(text)
const isMatchCount = text => /^SELECT count\(\*\)::integer AS count FROM public\./.test(text)

function fixture({ matches = [1, 2, 3, 4, 5, 6, 7], historicalForms = 4, failQuery } = {}) {
	const calls = []
	const failure = new Error("Simulated failure with a private address and credentials")
	const current = [...matches]
	let countIndex = 0
	let updateIndex = 0
	const client = {
		async connect() {
			calls.push({ action: "connect" })
			countIndex = 0
			updateIndex = 0
		},
		async query(text, values) {
			calls.push({ action: "query", text, values })
			if (failQuery?.(text)) throw failure
			if (isUpdate(text)) {
				const count = current[updateIndex] ?? 0
				current[updateIndex++] = 0
				return { rows: [{ count }] }
			}
			if (isHistoryCount(text)) return { rows: [{ count: String(historicalForms) }] }
			if (isMatchCount(text)) return { rows: [{ count: current[countIndex++ % 7] ?? 0 }] }
			return { rows: [] }
		},
		async end() {
			calls.push({ action: "end" })
		},
	}
	return { client, calls, failure }
}

test("address repair defaults to counts only, changes nothing, and closes its connection", async () => {
	const { client, calls } = fixture()
	assert.deepEqual(await repairLegacyAddresses(client), {
		status: "dry-run",
		matches: counts([1, 2, 3, 4, 5, 6, 7]),
		historicalForms: 4,
	})
	assert.equal(calls[0].action, "connect")
	assert.equal(calls.at(-1).action, "end")
	const queries = calls.filter(call => call.action === "query")
	assert.equal(queries.length, 8)
	for (const query of queries) {
		assert.match(query.text, /^SELECT count\(\*\)::integer AS count FROM public\./)
		assert.deepEqual(query.values, [legacyAddressFingerprint])
		assert.doesNotMatch(query.text, /\b(?:BEGIN|UPDATE|INSERT|DELETE|CREATE|ALTER|FOR UPDATE)\b/)
		assert.doesNotMatch(query.text, /SELECT (?:\*|record\.)/)
		assert.doesNotMatch(query.text, /LIKE|ILIKE/)
	}
})

test("explicit apply backs up exactly seven address fields inside one bounded transaction", async () => {
	const { client, calls } = fixture()
	const result = await repairLegacyAddresses(client, true)
	assert.deepEqual(result, {
		status: "applied",
		updated: counts([1, 2, 3, 4, 5, 6, 7]),
		remaining: zeroCounts,
		historicalForms: 4,
	})
	const queries = calls.filter(call => call.action === "query")
	assert.deepEqual(
		queries.slice(0, 4).map(query => query.text),
		[
			"BEGIN",
			"SET LOCAL lock_timeout = '3s'",
			"SET LOCAL statement_timeout = '15s'",
			"SET LOCAL search_path = pg_catalog, public",
		]
	)
	assert.match(queries[4].text, /CREATE TABLE IF NOT EXISTS public\.legacy_address_cleanup_backups/)
	assert.match(queries[4].text, /PRIMARY KEY \(table_name, row_id, field_name\)/)
	assert.match(queries[4].text, /original_address text NOT NULL/)
	assert.match(queries[4].text, /cleaned_at timestamptz NOT NULL DEFAULT now\(\)/)
	assert.match(
		queries[4].text,
		/ALTER TABLE public\.legacy_address_cleanup_backups ENABLE ROW LEVEL SECURITY/
	)
	assert.doesNotMatch(queries[4].text, /profile|jsonb|GRANT|POLICY/)
	const updates = queries.filter(query => isUpdate(query.text))
	assert.equal(updates.length, 7)
	for (const [index, query] of updates.entries()) {
		const [table, field] = targets[index]
		assert.deepEqual(query.values, [legacyAddressFingerprint, `public.${table}`, field])
		assert.match(query.text, /WITH candidates AS MATERIALIZED/)
		assert.match(query.text, new RegExp(`FROM public\\.${table} record`))
		assert.match(
			query.text,
			/encode\(sha256\(convert_to\(lower\(btrim\(.+\)\), 'UTF8'\)\), 'hex'\) = \$1/
		)
		assert.match(query.text, /FOR UPDATE OF record/)
		assert.match(query.text, /SELECT record\.id AS id, record\.id::text AS row_id/)
		assert.match(query.text, /WHERE target\.id = candidates\.id/)
		assert.doesNotMatch(query.text, /WHERE target\.id::text/)
		assert.match(query.text, /INSERT INTO public\.legacy_address_cleanup_backups/)
		assert.match(
			query.text,
			/SELECT \$2::text, row_id, \$3::text, original_address FROM candidates/
		)
		assert.match(query.text, /ON CONFLICT \(table_name, row_id, field_name\) DO NOTHING/)
		assert.match(
			query.text,
			/EXISTS \(SELECT 1 FROM preserved WHERE preserved\.row_id = candidates\.row_id\)/
		)
		assert.match(query.text, /backup\.table_name = \$2 AND backup\.row_id = candidates\.row_id/)
		assert.match(query.text, /backup\.field_name = \$3/)
		assert.match(query.text, new RegExp(`UPDATE public\\.${table} target`))
		assert.match(query.text, /SELECT count\(\*\)::integer AS count FROM updated/)
		assert.doesNotMatch(query.text, /LIKE|ILIKE|to_jsonb|jsonb_agg|SELECT record\.\*/)
		assert.doesNotMatch(
			query.text,
			/UPDATE public\.(?:audit_logs|sales_invoices|looseleaf_source_documents|bir_report_lines|bir_report_runs)/
		)
	}
	assert.match(updates[0].text, /SET business_address = '', updated_at = now\(\)/)
	assert.match(updates[1].text, /SET pos_supplier_address = NULL, updated_at = now\(\)/)
	assert.match(updates[2].text, /SET pos_supplier_address = '', updated_at = now\(\)/)
	assert.match(updates[3].text, /SET address = '', updated_at = now\(\)/)
	assert.match(updates[4].text, /SET seller_address = NULL, updated_at = now\(\)/)
	assert.equal(queries.filter(query => query.text === "BEGIN").length, 1)
	assert.equal(queries.filter(query => query.text === "COMMIT").length, 1)
	assert.equal(queries.filter(query => isMatchCount(query.text)).length, 8)
	assert.equal(queries.at(-1).text, "COMMIT")
	assert.equal(calls.at(-1).action, "end")
	assert.equal(JSON.stringify(result).includes(legacyAddressFingerprint), false)
})

test("BIR updates clear only existing root and nested addresses in draft, unfiled forms", async () => {
	const { client, calls } = fixture()
	await repairLegacyAddresses(client, true)
	const updates = calls.filter(call => isUpdate(call.text ?? ""))
	for (const query of updates.slice(5)) {
		assert.match(query.text, /record\.status = 'draft' AND record\.filed_at IS NULL/)
		assert.doesNotMatch(query.text, /status = '(?:generated|reviewed|finalized|submitted|voided)'/)
		assert.doesNotMatch(query.text, /SET (?:status|filed_at|output_path|report_run_id) =/)
	}
	assert.match(
		updates[5].text,
		/jsonb_set\(target\.form_data, '\{registeredAddress\}', '""'::jsonb, false\)/
	)
	assert.match(
		updates[6].text,
		/jsonb_set\(target\.form_data, '\{taxpayer,registeredAddress\}', '""'::jsonb, false\)/
	)
	const history = calls.find(call => isHistoryCount(call.text ?? ""))
	assert.match(history.text, /record\.status <> 'draft' OR record\.filed_at IS NOT NULL/)
	assert.match(history.text, /form_data #>> '\{registeredAddress\}'/)
	assert.match(history.text, /form_data #>> '\{taxpayer,registeredAddress\}'/)
	assert.match(history.text, /\sOR encode\(sha256\(convert_to\(lower\(btrim\(/)
})

test("reapplying an already-clean repair reports zero changes and never overwrites backups", async () => {
	const { client, calls } = fixture()
	assert.equal((await repairLegacyAddresses(client, true)).status, "applied")
	const second = await repairLegacyAddresses(client, true)
	assert.deepEqual(second, {
		status: "already-clean",
		updated: zeroCounts,
		remaining: zeroCounts,
		historicalForms: 4,
	})
	for (const query of calls.filter(call => isUpdate(call.text ?? ""))) {
		assert.match(query.text, /ON CONFLICT \(table_name, row_id, field_name\) DO NOTHING/)
		assert.doesNotMatch(query.text, /UPDATE public\.legacy_address_cleanup_backups|DO UPDATE/)
	}
})

test("settings, backup, update, verification, history count and commit failures roll back", async () => {
	for (const pattern of [
		/SET LOCAL lock_timeout/,
		/CREATE TABLE/,
		/WITH candidates/,
		/^SELECT count\(\*\)::integer AS count FROM public\.companies/,
		/record\.status <> 'draft'/,
		/^COMMIT$/,
	]) {
		const { client, calls, failure } = fixture({ failQuery: text => pattern.test(text) })
		await assert.rejects(repairLegacyAddresses(client, true), error => error === failure)
		assert.equal(calls.at(-2).text, "ROLLBACK")
		assert.equal(calls.at(-1).action, "end")
	}
})

test("remaining matches after updates fail verification and roll back", async () => {
	const { client, calls } = fixture()
	const query = client.query
	client.query = async (text, values) => {
		const result = await query(text, values)
		return isMatchCount(text) ? { rows: [{ count: 1 }] } : result
	}
	await assert.rejects(repairLegacyAddresses(client, true), {
		code: "LEGACY_ADDRESS_REPAIR_VERIFICATION_FAILED",
	})
	assert.equal(calls.at(-2).text, "ROLLBACK")
	assert.equal(
		calls.some(call => call.text === "COMMIT"),
		false
	)
	assert.equal(calls.at(-1).action, "end")
})

test("missing, fractional, negative and unsafe counts are refused", async () => {
	for (const value of [undefined, null, -1, 0.5, "-1", "NaN", Number.MAX_SAFE_INTEGER + 1]) {
		const { client, calls } = fixture()
		const query = client.query
		client.query = async (text, values) => {
			const result = await query(text, values)
			return isMatchCount(text) ? { rows: [{ count: value }] } : result
		}
		await assert.rejects(repairLegacyAddresses(client), {
			code: "LEGACY_ADDRESS_REPAIR_INVALID_COUNT",
		})
		assert.equal(calls.at(-1).action, "end")
		assert.equal(
			calls.some(call => call.text === "BEGIN"),
			false
		)
	}
})

test("rollback and close failures preserve the original failure", async () => {
	const { client, calls, failure } = fixture({
		failQuery: text => /WITH candidates|ROLLBACK/.test(text),
	})
	client.end = async () => {
		calls.push({ action: "end" })
		throw new Error("Private connection close failure")
	}
	await assert.rejects(repairLegacyAddresses(client, true), error => error === failure)
	assert.equal(calls.at(-2).text, "ROLLBACK")
	assert.equal(calls.at(-1).action, "end")
})

test("connection and dry-run failures close without beginning a transaction", async () => {
	const { client, calls, failure } = fixture()
	client.connect = async () => {
		calls.push({ action: "connect" })
		throw failure
	}
	await assert.rejects(repairLegacyAddresses(client, true), error => error === failure)
	assert.deepEqual(
		calls.map(call => call.action),
		["connect", "end"]
	)
	const dryRun = fixture({ failQuery: () => true })
	await assert.rejects(repairLegacyAddresses(dryRun.client), error => error === dryRun.failure)
	assert.equal(
		dryRun.calls.some(call => call.text === "BEGIN"),
		false
	)
	assert.equal(dryRun.calls.at(-1).action, "end")
})

test("only a single explicit apply argument enables writes", () => {
	assert.deepEqual(parseLegacyAddressRepairArgs([]), { apply: false, help: false })
	assert.deepEqual(parseLegacyAddressRepairArgs(["--apply"]), { apply: true, help: false })
	assert.deepEqual(parseLegacyAddressRepairArgs(["--help"]), { apply: false, help: true })
	for (const args of [
		["--force"],
		["apply"],
		["--apply", "--help"],
		["--apply", "--apply"],
		["--address", legacyAddressFingerprint],
	]) {
		assert.throws(() => parseLegacyAddressRepairArgs(args), { code: "INVALID_REPAIR_ARGUMENTS" })
	}
})

test("CLI help avoids configuration and invalid configuration never exposes private values", () => {
	const cli = fileURLToPath(new URL("../dist/repair-legacy-addresses.js", import.meta.url))
	const environment = {
		...process.env,
		DATABASE_URL: "postgresql://private-user:private-secret@bad-host:invalid-port/private-db",
		DOTENV_CONFIG_PATH: "/nonexistent-legacy-address-repair.env",
	}
	const help = spawnSync(process.execPath, [cli, "--help"], { env: environment, encoding: "utf8" })
	assert.equal(help.status, 0)
	assert.match(help.stdout, /repair:addresses/)
	assert.match(help.stdout, /draft, unfiled BIR/)
	assert.equal(help.stderr, "")
	const failure = spawnSync(process.execPath, [cli], { env: environment, encoding: "utf8" })
	assert.equal(failure.status, 1)
	assert.equal(failure.stdout, "")
	assert.equal(
		failure.stderr.trim(),
		"Legacy address repair failed (LEGACY_ADDRESS_REPAIR_FAILED)."
	)
	assert.doesNotMatch(
		failure.stderr,
		/private-user|private-secret|bad-host|private-db|postgresql:|Error:|at /
	)
	const invalidArgs = spawnSync(process.execPath, [cli, "--address", "private-value"], {
		env: environment,
		encoding: "utf8",
	})
	assert.equal(invalidArgs.status, 1)
	assert.equal(invalidArgs.stdout, "")
	assert.equal(
		invalidArgs.stderr.trim(),
		"Legacy address repair failed (INVALID_REPAIR_ARGUMENTS)."
	)
	assert.doesNotMatch(invalidArgs.stderr, /private-value/)
})

test("the cleanup command is explicit and never registered with startup or schema push", () => {
	const packageJson = JSON.parse(readFileSync(new URL("../package.json", import.meta.url), "utf8"))
	assert.equal(packageJson.scripts["repair:addresses"], "tsx src/repair-legacy-addresses.ts")
	for (const name of ["build", "push", "migrate", "seed", "fresh"]) {
		assert.doesNotMatch(packageJson.scripts[name], /repair:addresses|repair-legacy-addresses/)
	}
	const migrations = readFileSync(
		new URL("../src/apply-custom-migrations.ts", import.meta.url),
		"utf8"
	)
	assert.doesNotMatch(
		migrations,
		/repairLegacyAddresses|repair-legacy-addresses|legacy_address_cleanup_backups/
	)
})
