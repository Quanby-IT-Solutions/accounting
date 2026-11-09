import assert from "node:assert/strict"
import { spawnSync } from "node:child_process"
import { readFileSync } from "node:fs"
import test from "node:test"
import { fileURLToPath } from "node:url"

import {
	bootstrapOnPremiseDatabase,
	ONPREM_DATABASE_OBJECTS_SQL,
	ONPREM_EXPECTED_COLUMNS,
	ONPREM_SCHEMA_COLUMNS_SQL,
	resolveOnPremiseBootstrapTarget,
} from "../dist/bootstrap-onprem.js"
import {
	HISTORICAL_MIGRATION_URL,
	historicalDocumentNumberFunctionSql,
} from "../dist/historical-schema.js"

const environment = {
	NODE_ENV: "production",
	DEPLOYMENT_MODE: "onpremise",
	DATABASE_URL: "postgresql://qaccounting:fake-local-db-password@postgres:5432/qaccounting",
	DB_SSL_MODE: "disable",
	DB_ALLOW_LOCAL_PLAINTEXT: "true",
	ONPREM_ADMIN_EMAIL: "local.operator@example.test",
	ONPREM_ADMIN_NAME: "Local Operator",
	ONPREM_ADMIN_PASSWORD: "Vivid-Mango-Creek-72!",
}

test("catalog expectations preserve PostgreSQL array types and serial column storage types", () => {
	for (const table of [
		"sales_invoice",
		"sales_invoice_line",
		"purchase_invoice",
		"purchase_invoice_line",
		"retired_accounting_records",
	])
		assert.ok(ONPREM_EXPECTED_COLUMNS.some(column => column.table_name === table))
	assert.ok(
		!ONPREM_EXPECTED_COLUMNS.some(column =>
			[
				"sales_invoices",
				"sales_invoice_lines",
				"ap_supplier_invoices",
				"ap_supplier_invoice_lines",
				"ap_payments",
				"ap_invoices",
				"ap_invoice_lines",
				"ar_invoices",
				"ar_invoice_lines",
				"ar_payments",
				"ar_credit_memos",
			].includes(column.table_name)
		)
	)
	for (const [table, column] of [
		["company_onboarding_progress", "skipped_steps"],
		["tax_schedule_templates", "applicable_account_codes"],
	]) {
		assert.equal(
			ONPREM_EXPECTED_COLUMNS.find(
				expected => expected.table_name === table && expected.column_name === column
			)?.sql_type,
			"text[]"
		)
	}
	assert.equal(
		ONPREM_EXPECTED_COLUMNS.find(
			expected => expected.table_name === "password_history" && expected.column_name === "id"
		)?.sql_type,
		"integer"
	)
})

function fixture({
	hasObjects = false,
	columns = ONPREM_EXPECTED_COLUMNS,
	adminReady = true,
	hasUsers = false,
	locked = true,
	failQuery = () => false,
	failCommand = () => false,
} = {}) {
	const calls = []
	const failure = new Error("Synthetic failure with private credentials")
	const client = {
		async connect() {
			calls.push({ action: "connect" })
		},
		async query(text, values) {
			calls.push({ action: "query", text, values })
			if (failQuery(text)) throw failure
			if (/current_database\(\)/.test(text))
				return {
					rows: [
						{
							database_name: "qaccounting",
							role_name: "qaccounting",
							superuser: false,
							create_database: false,
							create_role: false,
						},
					],
				}
			if (/pg_try_advisory_lock/.test(text)) return { rows: [{ locked }] }
			if (text === ONPREM_DATABASE_OBJECTS_SQL) return { rows: [{ has_objects: hasObjects }] }
			if (text === ONPREM_SCHEMA_COLUMNS_SQL) return { rows: columns }
			if (/AS admin_ready/.test(text)) return { rows: [{ admin_ready: adminReady }] }
			if (/AS has_users/.test(text)) return { rows: [{ has_users: hasUsers }] }
			return { rows: [] }
		},
		async end() {
			calls.push({ action: "end" })
		},
	}
	const dependencies = {
		async runCommand(args, childEnvironment) {
			calls.push({ action: "command", args, environment: childEnvironment })
			if (failCommand(args)) throw failure
		},
		async hashPassword(password) {
			calls.push({ action: "hash", password })
			return "synthetic-compatible-password-hash"
		},
		createId: () => "synthetic-local-admin-id",
	}
	return { client, dependencies, calls, failure }
}

test("bootstrap refuses cloud mode, remote targets, alternate databases and connection-query overrides before connecting", async () => {
	for (const overrides of [
		{ DEPLOYMENT_MODE: undefined },
		{ DEPLOYMENT_MODE: "cloud" },
		{ DEPLOYMENT_MODE: "onprem" },
		{ DATABASE_URL: "postgresql://qaccounting:fake@remote.example.test:5432/qaccounting" },
		{ DATABASE_URL: "postgresql://qaccounting:fake@postgres.example.test:5432/qaccounting" },
		{ DATABASE_URL: "postgresql://qaccounting:fake@10.0.0.1:5432/qaccounting" },
		{ DATABASE_URL: "postgresql://qaccounting:fake@postgres:5432/existing-company" },
		{ DATABASE_URL: "postgresql://postgres:fake@postgres:5432/qaccounting" },
		{ DATABASE_URL: "postgresql://qaccounting@postgres:5432/qaccounting" },
		{ DATABASE_URL: `${environment.DATABASE_URL}?host=remote.example.test` },
		{ DATABASE_URL: `${environment.DATABASE_URL}?database=existing-company` },
		{ DB_SSL_MODE: "require" },
		{ DB_ALLOW_LOCAL_PLAINTEXT: "TRUE" },
	]) {
		const { client, dependencies, calls } = fixture()
		await assert.rejects(
			bootstrapOnPremiseDatabase(client, { ...environment, ...overrides }, dependencies)
		)
		assert.deepEqual(calls, [])
	}
	for (const host of ["postgres", "localhost", "127.0.0.1", "[::1]"]) {
		const result = resolveOnPremiseBootstrapTarget({
			...environment,
			DATABASE_URL: `postgresql://qaccounting:fake@${host}:5432/qaccounting`,
		})
		assert.equal(result.ssl, false)
	}
})

test("fresh bootstrap creates the schema explicitly and exactly one administrator with only hashed credentials", async () => {
	const { client, dependencies, calls } = fixture()
	assert.deepEqual(await bootstrapOnPremiseDatabase(client, environment, dependencies), {
		status: "initialized",
	})
	const commands = calls.filter(call => call.action === "command")
	assert.deepEqual(
		commands.map(command => command.args),
		[
			["exec", "drizzle-kit", "push", "--force"],
			["exec", "tsx", "src/apply-custom-migrations.ts"],
		]
	)
	const objectCheck = calls.findIndex(call => call.text === ONPREM_DATABASE_OBJECTS_SQL)
	assert.ok(objectCheck < calls.findIndex(call => call.action === "command"))
	const queries = calls.filter(call => call.action === "query")
	const inserts = queries.filter(query => /^INSERT/.test(query.text))
	assert.equal(inserts.length, 3)
	assert.match(inserts[0].text, /INSERT INTO public.users/)
	assert.match(inserts[0].text, /'super_administrator', true/)
	assert.doesNotMatch(inserts[0].text, /user_type|SuperAdmin/)
	assert.ok(!ONPREM_EXPECTED_COLUMNS.some(column => column.column_name === "user_type"))
	assert.match(inserts[0].text, /true, NULL, NULL, true, NULL/)
	assert.deepEqual(inserts[0].values, [
		"synthetic-local-admin-id",
		environment.ONPREM_ADMIN_EMAIL,
		environment.ONPREM_ADMIN_NAME,
	])
	assert.match(inserts[1].text, /'credential'/)
	assert.equal(inserts[1].values[2], "synthetic-compatible-password-hash")
	assert.deepEqual(inserts[2].values, [
		"synthetic-local-admin-id",
		"synthetic-compatible-password-hash",
	])
	assert.ok(queries.some(query => query.text === "COMMIT"))
	assert.equal(
		queries.some(query => query.text === "ROLLBACK"),
		false
	)
	assert.doesNotMatch(JSON.stringify(queries), new RegExp(environment.ONPREM_ADMIN_PASSWORD))
	assert.equal(calls.at(-1).action, "end")
	assert.match(calls.at(-2).text, /pg_advisory_unlock/)
})

test("fresh bootstrap prepares the exact immutable number function before creating its lookup index", async () => {
	const { client, dependencies, calls } = fixture()
	const originalRun = dependencies.runCommand
	const statement = historicalDocumentNumberFunctionSql()
	const migration = readFileSync(HISTORICAL_MIGRATION_URL, "utf8")
	assert.ok(migration.includes(statement))
	assert.match(
		statement,
		/^CREATE OR REPLACE FUNCTION accounting_document_number_key\(value text\) RETURNS text/
	)
	assert.doesNotMatch(
		statement,
		/CREATE (?:INDEX|TRIGGER)|ALTER TABLE|INSERT INTO|UPDATE public|DELETE FROM/
	)
	dependencies.runCommand = async (args, childEnvironment) => {
		if (args.includes("drizzle-kit")) {
			const preparation = calls.filter(call => call.text === statement)
			assert.equal(
				preparation.length,
				1,
				"the index function must already exist when schema push begins"
			)
			const readyCheck = calls.findIndex(call => call.text === ONPREM_DATABASE_OBJECTS_SQL)
			const passwordHash = calls.findIndex(call => call.action === "hash")
			const createFunction = calls.findIndex(call => call.text === statement)
			assert.ok(readyCheck < passwordHash && passwordHash < createFunction)
		}
		return originalRun(args, childEnvironment)
	}
	await bootstrapOnPremiseDatabase(client, environment, dependencies)
})

test("function preparation failure stops before schema push and administrator writes", async () => {
	const { client, dependencies, calls, failure } = fixture({
		failQuery: text => text.startsWith("CREATE OR REPLACE FUNCTION accounting_document_number_key"),
	})
	await assert.rejects(
		bootstrapOnPremiseDatabase(client, environment, dependencies),
		error => error === failure
	)
	assert.equal(
		calls.some(call => call.action === "command" || /^INSERT/.test(call.text ?? "")),
		false
	)
	assert.match(calls.at(-2).text, /pg_advisory_unlock/)
	assert.equal(calls.at(-1).action, "end")
})

test("invalid administrator settings are rejected before any schema writes", async () => {
	for (const overrides of [
		{ ONPREM_ADMIN_EMAIL: undefined },
		{ ONPREM_ADMIN_EMAIL: "invalid-email" },
		{ ONPREM_ADMIN_NAME: "" },
		{ ONPREM_ADMIN_PASSWORD: undefined },
		{ ONPREM_ADMIN_PASSWORD: "Password123!" },
		{ ONPREM_ADMIN_PASSWORD: "weak" },
	]) {
		const { client, dependencies, calls } = fixture()
		await assert.rejects(
			bootstrapOnPremiseDatabase(client, { ...environment, ...overrides }, dependencies)
		)
		assert.equal(
			calls.some(call => call.action === "command" || call.action === "hash"),
			false
		)
		assert.equal(
			calls.some(call => /^(?:INSERT|UPDATE|DELETE|ALTER|CREATE|BEGIN)/.test(call.text ?? "")),
			false
		)
		assert.equal(calls.at(-1).action, "end")
	}
})

test("rerunning a compatible initialized database preserves every existing account, password and company row", async () => {
	const { client, dependencies, calls } = fixture({ hasObjects: true })
	const rerunEnvironment = {
		...environment,
		ONPREM_ADMIN_EMAIL: undefined,
		ONPREM_ADMIN_PASSWORD: undefined,
		ONPREM_ADMIN_NAME: undefined,
	}
	assert.deepEqual(await bootstrapOnPremiseDatabase(client, rerunEnvironment, dependencies), {
		status: "already-initialized",
	})
	assert.equal(
		calls.some(call => call.action === "hash" || call.action === "command"),
		false
	)
	assert.equal(
		calls.some(call =>
			/\b(?:INSERT|UPDATE|DELETE|DROP|ALTER|CREATE|TRUNCATE)\b/.test(call.text ?? "")
		),
		false
	)
	assert.equal(calls.at(-1).action, "end")
})

test("nonempty, incomplete or incompatible local databases are refused without migrations", async () => {
	for (const options of [
		{ columns: [] },
		{ columns: ONPREM_EXPECTED_COLUMNS.slice(1) },
		{
			columns: [
				{ ...ONPREM_EXPECTED_COLUMNS[0], sql_type: "unrelated_type" },
				...ONPREM_EXPECTED_COLUMNS.slice(1),
			],
		},
		{
			columns: [
				{ ...ONPREM_EXPECTED_COLUMNS[0], not_null: !ONPREM_EXPECTED_COLUMNS[0].not_null },
				...ONPREM_EXPECTED_COLUMNS.slice(1),
			],
		},
		{ adminReady: false },
	]) {
		const { client, dependencies, calls } = fixture({ hasObjects: true, ...options })
		await assert.rejects(bootstrapOnPremiseDatabase(client, environment, dependencies), {
			code: "ONPREM_DATABASE_NOT_EMPTY",
		})
		assert.equal(
			calls.some(call => call.action === "command" || call.action === "hash"),
			false
		)
	}
})

test("a concurrent bootstrap and a malformed catalog result fail closed", async () => {
	for (const options of [{ locked: false }, { hasObjects: undefined }]) {
		const { client, dependencies, calls } = fixture(options)
		if (options.hasObjects === undefined && !("locked" in options)) {
			client.query = async text => {
				calls.push({ action: "query", text })
				if (/current_database\(\)/.test(text))
					return {
						rows: [
							{
								database_name: "qaccounting",
								role_name: "qaccounting",
								superuser: false,
								create_database: false,
								create_role: false,
							},
						],
					}
				return { rows: /pg_try_advisory_lock/.test(text) ? [{ locked: true }] : [] }
			}
		}
		await assert.rejects(bootstrapOnPremiseDatabase(client, environment, dependencies))
		assert.equal(
			calls.some(call => call.action === "command"),
			false
		)
		assert.equal(calls.at(-1).action, "end")
	}
})

test("schema command failures stop before administrator writes and release the bootstrap lock", async () => {
	for (const command of ["drizzle-kit", "tsx"]) {
		const { client, dependencies, calls, failure } = fixture({
			failCommand: args => args.includes(command),
		})
		await assert.rejects(
			bootstrapOnPremiseDatabase(client, environment, dependencies),
			error => error === failure
		)
		assert.equal(
			calls.some(call => /^INSERT/.test(call.text ?? "")),
			false
		)
		assert.match(calls.at(-2).text, /pg_advisory_unlock/)
		assert.equal(calls.at(-1).action, "end")
	}
})

test("an incomplete schema after creation is rejected before any administrator write", async () => {
	const { client, dependencies, calls } = fixture({ columns: [] })
	await assert.rejects(bootstrapOnPremiseDatabase(client, environment, dependencies), {
		code: "ONPREM_SCHEMA_INCOMPLETE",
	})
	assert.equal(
		calls.some(call => /^INSERT/.test(call.text ?? "")),
		false
	)
})

test("concurrent user creation rolls back instead of adding a second administrator", async () => {
	const { client, dependencies, calls } = fixture({ hasUsers: true })
	await assert.rejects(bootstrapOnPremiseDatabase(client, environment, dependencies), {
		code: "ONPREM_DATABASE_NOT_EMPTY",
	})
	assert.ok(calls.some(call => call.text === "ROLLBACK"))
	assert.equal(
		calls.some(call => /^INSERT/.test(call.text ?? "")),
		false
	)
})

test("administrator insert and commit failures roll back without losing their original error", async () => {
	for (const pattern of [
		/INSERT INTO public.users/,
		/INSERT INTO public.accounts/,
		/INSERT INTO public.password_history/,
		/^COMMIT$/,
	]) {
		const { client, dependencies, calls, failure } = fixture({
			failQuery: text => pattern.test(text) || text === "ROLLBACK",
		})
		await assert.rejects(
			bootstrapOnPremiseDatabase(client, environment, dependencies),
			error => error === failure
		)
		assert.ok(calls.some(call => call.text === "ROLLBACK"))
		assert.equal(calls.at(-1).action, "end")
	}
})

test("CLI help and invalid local targets never connect or expose private input", () => {
	const cli = fileURLToPath(new URL("../dist/bootstrap-onprem.js", import.meta.url))
	const fakeEnvironment = {
		PATH: process.env.PATH,
		DEPLOYMENT_MODE: "cloud",
		DATABASE_URL: "postgresql://private-user:private-password@remote.example.test/private-db",
	}
	const help = spawnSync(process.execPath, [cli, "--help"], {
		encoding: "utf8",
		env: fakeEnvironment,
	})
	assert.equal(help.status, 0)
	assert.match(help.stdout, /bootstrap:onprem/)
	const failure = spawnSync(process.execPath, [cli], { encoding: "utf8", env: fakeEnvironment })
	assert.equal(failure.status, 1)
	assert.equal(failure.stderr.trim(), "Local database bootstrap failed (ONPREM_MODE_REQUIRED).")
	assert.doesNotMatch(failure.stderr, /private-user|private-password|remote\.example|postgresql:/)
})
