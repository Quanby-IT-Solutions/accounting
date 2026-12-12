import assert from "node:assert/strict"
import { spawn } from "node:child_process"
import { randomUUID } from "node:crypto"
import { existsSync, realpathSync } from "node:fs"
import { mkdtemp, rm } from "node:fs/promises"
import net from "node:net"
import { tmpdir } from "node:os"
import { basename, dirname, isAbsolute, join, relative, resolve } from "node:path"
import test from "node:test"
import { is, sql } from "drizzle-orm"
import { getTableConfig, isPgEnum, PgDialect, PgTable } from "drizzle-orm/pg-core"
import pg from "pg"

import {
	inspectModuleSchema,
	MODULE_SCHEMA_COLUMNS,
	MODULE_SCHEMA_MIGRATIONS,
	runModuleSchemaCommand,
} from "../dist/module-schema.js"
import * as schema from "../dist/schema.js"

const prefix = "module-schema-private-postgres-"
const bin =
	process.platform === "win32" ? "C:/Program Files/PostgreSQL/18/bin" : "/usr/lib/postgresql/18/bin"
const binary = name => join(bin, `${name}${process.platform === "win32" ? ".exe" : ""}`)
const available = ["initdb", "pg_ctl"].every(name => existsSync(binary(name)))
const tables = new Map(
	Object.values(schema)
		.filter(value => is(value, PgTable))
		.map(table => [getTableConfig(table).name, table])
)
const enums = new Map(
	Object.values(schema)
		.filter(isPgEnum)
		.map(value => [value.enumName, value])
)
const newTables = new Set(["adjustment_documents", "eis_submissions", "eis_submission_attempts"])
const newColumns = new Map([
	[
		"sales_invoice",
		[
			"beneficiary_id_type",
			"beneficiary_id_no",
			"statutory_discount_breakdown",
			"statutory_benefit_verification",
			"offline_reference",
			"offline_created_at",
			"offline_provisional_number",
			"final_number",
			"renumbered_at",
			"renumber_reason",
			"client_device_id",
			"server_received_at",
			"offline_device_created_at",
			"offline_idempotency_key",
		],
	],
	["sales_invoice_line", ["exclude_from_statutory_benefit"]],
	["products_services", ["statutory_discount_classification"]],
	["ap_vouchers", ["payment_bank", "approved_at"]],
	["reconciliation_items", ["treasury_transaction_id"]],
])
const inspectedColumns = new Set(
	MODULE_SCHEMA_COLUMNS.map(({ table, column }) => `${table}.${column}`)
)

async function freePort() {
	const server = net.createServer()
	await new Promise((accept, reject) => {
		server.once("error", reject)
		server.listen({ host: "127.0.0.1", port: 0 }, accept)
	})
	const address = server.address()
	assert.ok(address && typeof address !== "string")
	await new Promise((accept, reject) => server.close(error => (error ? reject(error) : accept())))
	return address.port
}

test(
	"module readiness and reviewed upgrades against every current Drizzle physical table",
	{
		skip: available ? false : "Native PostgreSQL18 unavailable",
		timeout: 120_000,
	},
	async t => {
		const temporaryRoot = realpathSync(tmpdir())
		const directory = realpathSync(await mkdtemp(join(temporaryRoot, prefix)))
		const data = join(directory, "data"),
			port = await freePort()
		let started = false,
			client
		const run = (name, args) =>
			new Promise((accept, reject) => {
				const child = spawn(binary(name), args, { windowsHide: true, stdio: "ignore" })
				const timer = setTimeout(() => {
					child.kill()
					reject(new Error(`${name} timed out`))
				}, 45_000)
				child.once("error", error => {
					clearTimeout(timer)
					reject(error)
				})
				child.once("exit", code => {
					clearTimeout(timer)
					code === 0 ? accept() : reject(new Error(`${name} failed in private cluster`))
				})
			})
		const assertOwned = () => {
			const target = realpathSync(directory),
				inside = relative(temporaryRoot, target)
			assert.equal(target, directory)
			assert.equal(dirname(target), temporaryRoot)
			assert.ok(inside && !isAbsolute(inside) && !inside.startsWith(".."))
			assert.ok(basename(target).startsWith(prefix))
			assert.equal(resolve(data), join(target, "data"))
		}
		t.after(async () => {
			await client?.end()
			assertOwned()
			if (started || existsSync(join(data, "postmaster.pid")))
				await run("pg_ctl", ["-D", data, "-m", "fast", "-w", "-t", "30", "stop"])
			assert.ok(!existsSync(join(data, "postmaster.pid")))
			assertOwned()
			await rm(directory, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 })
			assert.ok(!existsSync(directory))
		})
		// This private cluster never loads application clients, dotenv or configured DB URLs.
		await run("initdb", ["-D", data, "-A", "trust", "--no-locale", "-E", "UTF8", "-U", "postgres"])
		await run("pg_ctl", [
			"-D",
			data,
			"-l",
			join(directory, "postgres.log"),
			"-w",
			"-t",
			"30",
			"start",
			"-o",
			`-h 127.0.0.1 -p ${port} -F -c max_connections=5`,
		])
		started = true
		client = new pg.Client({
			host: "127.0.0.1",
			port,
			database: "postgres",
			user: "postgres",
			password: "",
			ssl: false,
			connectionTimeoutMillis: 10_000,
			query_timeout: 10_000,
			options: "-c timezone=UTC",
		})
		await client.connect()
		const identity = (
			await client.query(
				"SELECT current_setting('data_directory') AS directory,host(inet_server_addr()) AS host,inet_server_port() AS port"
			)
		).rows[0]
		assert.equal(realpathSync(identity.directory), realpathSync(data))
		assert.equal(identity.host, "127.0.0.1")
		assert.equal(identity.port, port)
		const dialect = new PgDialect()
		const execute = statement => {
			const query = dialect.sqlToQuery(statement)
			return client.query(query.sql, query.params)
		}
		// Exact application column types, nullability and enums. Unrelated defaults,
		// indexes and FKs are deliberately unnecessary for this catalog-only inspector.
		for (const [name, value] of enums) {
			if (name === "adjustment_document_type") continue
			await execute(
				sql`CREATE TYPE ${sql.identifier(name)} AS ENUM (${sql.join(
					value.enumValues
						.filter(
							label => name !== "account_type" || !["contra_asset", "contra_equity"].includes(label)
						)
						.map(label => sql.raw(`'${label.replaceAll("'", "''")}'`)),
					sql.raw(",")
				)})`
			)
		}
		for (const [name, table] of tables) {
			if (newTables.has(name)) continue
			const columns = getTableConfig(table).columns.map(
				column =>
					sql`${sql.identifier(column.name)} ${sql.raw(column.getSQLType() + "[]".repeat(column.dimensions ?? 0))}${sql.raw(column.notNull ? " NOT NULL" : "")}${sql.raw(column.primary ? " PRIMARY KEY" : "")}`
			)
			await execute(sql`CREATE TABLE ${sql.identifier(name)} (${sql.join(columns, sql.raw(","))})`)
			for (const column of newColumns.get(name) ?? [])
				await execute(
					sql`ALTER TABLE ${sql.identifier(name)} DROP COLUMN IF EXISTS ${sql.identifier(column)}`
				)
		}
		// The reviewed adjustment-series migration uses these application defaults.
		await client.query(`ALTER TABLE document_series ALTER COLUMN created_at SET DEFAULT now(),
			ALTER COLUMN updated_at SET DEFAULT now();
			ALTER TABLE audit_logs ALTER COLUMN created_at SET DEFAULT now()`)
		const fixtureValue = column => {
			if (column.dimensions) return []
			if (column.enumValues?.length) return column.enumValues[0]
			const type = column.getSQLType()
			if (type === "uuid") return randomUUID()
			if (type === "boolean") return false
			if (/^(integer|bigint|numeric)/.test(type)) return "0"
			if (type === "date" || type.startsWith("timestamp")) return "2026-11-29T00:00:00Z"
			if (type === "jsonb") return {}
			if (type === "bytea") return Buffer.from("synthetic")
			return "Synthetic fixture"
		}
		const insert = async (name, overrides) => {
			const columns = getTableConfig(tables.get(name)).columns.filter(
				column =>
					!(newColumns.get(name) ?? []).includes(column.name) &&
					(Object.hasOwn(overrides, column.name) ||
						(column.notNull && column.getSQLType() !== "serial"))
			)
			const values = columns.map(column =>
				Object.hasOwn(overrides, column.name) ? overrides[column.name] : fixtureValue(column)
			)
			await execute(
				sql`INSERT INTO ${sql.identifier(name)} (${sql.join(
					columns.map(column => sql.identifier(column.name)),
					sql.raw(",")
				)}) VALUES (${sql.join(
					values.map(value => sql`${value}`),
					sql.raw(",")
				)})`
			)
		}
		await insert("companies", {
			id: "synthetic-company",
			legal_name: "Synthetic preservation company",
		})
		await insert("users", {
			id: "synthetic-actor",
			email: "synthetic@example.invalid",
			name: "Synthetic actor",
		})
		await insert("sales_invoice", {
			id: 41,
			company_id: "synthetic-company",
			receipt_no: "000041",
			invoice_no: "000041",
			transaction_no: "SYNTHETIC-41",
			gross_amount: "1120.00",
			output_vat_amount: "120.00",
			discount_amount: "0.00",
			net_amount: "1120.00",
			status: "posted",
		})
		await insert("sales_invoice_line", {
			id: 51,
			sales_invoice_id: 41,
			line_no: 1,
			description: "Preserve recorded invoice line",
			gross_amount: "1120.00",
			output_vat_amount: "120.00",
			net_amount: "1120.00",
		})
		await insert("products_services", {
			id: 61,
			company_id: "synthetic-company",
			sku: "SYNTHETIC-61",
			barcode: "SYNTHETIC-61",
			name: "Preserve catalogue price",
			unit_price: "1120.00",
		})
		await insert("purchase_invoice", {
			id: 71,
			invoice_no: "SYNTHETIC-PURCHASE-71",
			gross_amount: "1000.00",
			tax_amount: "120.00",
			total_amount: "1120.00",
		})
		await insert("gl_journal_entries", {
			id: 81,
			company_id: "synthetic-company",
			description: "Preserve recorded journal",
			reference_no: "SYNTHETIC-JE-81",
			period: "2026-11",
			fiscal_year: "2026",
			status: "Posted",
		})
		await insert("chart_of_accounts", {
			id: 91,
			company_id: "synthetic-company",
			account_code: "SYNTHETIC-ASSET-91",
			account_name: "Preserve existing asset",
			account_type: "asset",
			normal_balance: "debit",
		})
		const sentinels = [
			"companies",
			"users",
			"sales_invoice",
			"sales_invoice_line",
			"products_services",
			"purchase_invoice",
			"gl_journal_entries",
			"chart_of_accounts",
		]
		const snapshot = async () => {
			const result = {}
			for (const name of sentinels)
				result[name] = (
					await client.query(
						`SELECT (to_jsonb(record)-$1::text[]) AS row,xmin::text,ctid::text FROM "${name}" record ORDER BY id`,
						[newColumns.get(name) ?? []]
					)
				).rows
			return result
		}
		const before = await snapshot()
		const trace = []
		const observed = {
			query: async (text, values) => {
				trace.push(text)
				return client.query(text, values)
			},
		}
		const options = { apply: true, expectedDatabase: "postgres" }
		await t.test(
			"read-only inspection identifies missing additive fields, enum labels, tables and evidence guards",
			async () => {
				const result = await runModuleSchemaCommand(observed, { ...options, apply: false })
				assert.equal(result.status, "migration_required")
				assert.equal(result.checkedTables, tables.size)
				assert.equal(result.checkedColumns, MODULE_SCHEMA_COLUMNS.length)
				for (const [name, columns] of newColumns)
					for (const column of columns)
						if (inspectedColumns.has(`${name}.${column}`))
							assert.ok(result.missingColumns.includes(`${name}.${column}`))
				assert.ok(result.missingColumns.includes("adjustment_documents.document_no"))
				assert.ok(result.missingColumns.includes("eis_submissions.snapshot"))
				assert.ok(result.missingEnumValues.includes("adjustment_document_type.refund"))
				assert.ok(result.missingEnumValues.includes("account_type.contra_asset"))
				assert.deepEqual(result.incompatibleColumns, [])
				assert.equal(result.missingGuards.length, 3)
				assert.deepEqual(result.missingSequences, ["adjustment_documents.id"])
				assert.ok(trace.every(query => /^\s*SELECT\b/i.test(query)))
				assert.deepEqual(await snapshot(), before)
			}
		)
		await t.test(
			"an incompatible older adjustment table cannot block invoice additions or compatible EIS setup",
			async () => {
				await client.query(`CREATE TABLE adjustment_documents (
					id serial PRIMARY KEY,company_id text NOT NULL,document_no text NOT NULL UNIQUE,legacy_payload jsonb NOT NULL
				); INSERT INTO adjustment_documents(company_id,document_no,legacy_payload)
				VALUES('synthetic-company','SYNTHETIC-LEGACY-ADJ','{"preserve":1120.00}')`)
				const legacyQuery =
					"SELECT to_jsonb(record) AS row,xmin::text,ctid::text FROM adjustment_documents record"
				const legacy = (await client.query(legacyQuery)).rows
				try {
					const result = await runModuleSchemaCommand(client, options)
					assert.equal(result.status, "migration_required")
					assert.deepEqual(result.migrationFailures, [
						{ migration: "20260828120000_add_adjustment_documents.sql", sqlState: "42703" },
						{ migration: "20261130180000_adjustment_series_types.sql", sqlState: "42704" },
						{ migration: "20261130181000_adjustment_serial_series.sql", sqlState: "42703" },
					])
					assert.deepEqual(
						result.applied,
						MODULE_SCHEMA_MIGRATIONS.filter(
							name => !result.migrationFailures.some(failure => failure.migration === name)
						)
					)
					for (const [name, columns] of newColumns)
						for (const column of columns)
							assert.ok(!result.missingColumns.includes(`${name}.${column}`))
					assert.ok(
						!result.missingColumns.some(
							column =>
								column.startsWith("eis_submissions.") ||
								column.startsWith("eis_submission_attempts.")
						)
					)
					assert.ok(result.missingColumns.includes("adjustment_documents.source_module"))
					assert.deepEqual((await client.query(legacyQuery)).rows, legacy)
					assert.deepEqual(await snapshot(), before)
				} finally {
					// Only this deliberately incomplete, synthetic table in the private cluster.
					await client.query("DROP TABLE adjustment_documents")
				}
			}
		)
		await t.test(
			"only reviewed DDL files repair the known lag and preserve every financial sentinel tuple",
			async () => {
				trace.length = 0
				const result = await runModuleSchemaCommand(observed, options)
				assert.deepEqual(result.applied, [...MODULE_SCHEMA_MIGRATIONS])
				assert.deepEqual(result.migrationFailures, [])
				assert.equal(result.status, "ready", JSON.stringify(result))
				assert.equal(result.checkedTables, tables.size)
				assert.deepEqual(await snapshot(), before)
				assert.ok(!trace.some(query => /^\s*(INSERT|UPDATE|DELETE|TRUNCATE)\b/i.test(query)))
				assert.deepEqual(
					(
						await client.query(
							"SELECT beneficiary_id_type,beneficiary_id_no,statutory_discount_breakdown,statutory_benefit_verification,offline_reference,offline_created_at FROM sales_invoice WHERE id=41"
						)
					).rows[0],
					{
						beneficiary_id_type: null,
						beneficiary_id_no: null,
						statutory_discount_breakdown: null,
						statutory_benefit_verification: null,
						offline_reference: null,
						offline_created_at: null,
					}
				)
				assert.equal(
					(
						await client.query(
							"SELECT exclude_from_statutory_benefit FROM sales_invoice_line WHERE id=51"
						)
					).rows[0].exclude_from_statutory_benefit,
					false
				)
			}
		)
		await t.test(
			"the additive enum upgrade permits Contra Asset saves after commit and preserves existing accounts",
			async () => {
				const labels = (
					await client.query(
						"SELECT e.enumlabel FROM pg_enum e JOIN pg_type t ON t.oid=e.enumtypid WHERE t.typname='account_type' ORDER BY e.enumsortorder"
					)
				).rows.map(row => row.enumlabel)
				assert.deepEqual(labels, [...enums.get("account_type").enumValues])
				await client.query("BEGIN")
				try {
					await insert("chart_of_accounts", {
						id: 92,
						company_id: "synthetic-company",
						account_code: "SYNTHETIC-CONTRA-92",
						account_name: "Synthetic accumulated depreciation",
						account_type: "contra_asset",
						normal_balance: "credit",
					})
					await client.query(
						"UPDATE chart_of_accounts SET account_type='asset' WHERE id=92; UPDATE chart_of_accounts SET account_type='contra_asset',account_name='Edited synthetic accumulated depreciation' WHERE id=92"
					)
					assert.deepEqual(
						(
							await client.query(
								"SELECT account_type::text,normal_balance::text,account_name FROM chart_of_accounts WHERE id=92"
							)
						).rows[0],
						{
							account_type: "contra_asset",
							normal_balance: "credit",
							account_name: "Edited synthetic accumulated depreciation",
						}
					)
				} finally {
					await client.query("ROLLBACK")
				}
				assert.deepEqual(await snapshot(), before)
			}
		)
		await t.test(
			"reapplying a ready schema runs no DDL and keeps existing rows unchanged",
			async () => {
				trace.length = 0
				const result = await runModuleSchemaCommand(observed, options)
				assert.equal(result.status, "ready")
				assert.deepEqual(result.applied, [])
				assert.deepEqual(result.migrationFailures, [])
				assert.ok(trace.every(query => /^\s*SELECT\b/i.test(query)))
				assert.deepEqual(await snapshot(), before)
			}
		)
		await t.test(
			"a native feature error stays reported even when the existing catalog is otherwise ready",
			async () => {
				await client.query(
					"ALTER TABLE adjustment_documents DISABLE TRIGGER adjustment_document_immutable"
				)
				await client.query(`CREATE FUNCTION synthetic_native_feature_failure() RETURNS event_trigger LANGUAGE plpgsql AS $$
				BEGIN
					IF current_query() LIKE '%CREATE TABLE IF NOT EXISTS public.eis_submissions%' THEN
						RAISE EXCEPTION USING ERRCODE='0A000', MESSAGE='Synthetic unsupported native feature';
					END IF;
				END; $$;
				CREATE EVENT TRIGGER synthetic_eis_native_feature_failure ON ddl_command_start WHEN TAG IN ('CREATE TABLE')
				EXECUTE FUNCTION synthetic_native_feature_failure()`)
				try {
					const result = await runModuleSchemaCommand(client, options)
					assert.equal(result.status, "migration_required")
					assert.deepEqual(result.migrationFailures, [
						{ migration: "20261128150000_bir_eis_submissions.sql", sqlState: "0A000" },
					])
					assert.deepEqual(
						result.applied,
						MODULE_SCHEMA_MIGRATIONS.filter(
							name => name !== "20261128150000_bir_eis_submissions.sql"
						)
					)
					assert.equal((await inspectModuleSchema(client)).status, "ready")
					assert.deepEqual(await snapshot(), before)
				} finally {
					await client.query(
						"DROP EVENT TRIGGER synthetic_eis_native_feature_failure; DROP FUNCTION synthetic_native_feature_failure()"
					)
				}
			}
		)
		await t.test(
			"the installed adjustment and EIS evidence triggers actually reject mutation",
			async () => {
				await client.query(
					"INSERT INTO adjustment_documents(company_id,document_no,document_type,source_module,source_record_id,original_sales_invoice_id,original_document_no,original_snapshot,adjustment_snapshot) VALUES('synthetic-company','ADJ-2026-000001','refund','refund-transactions','1',41,'000041','{}','{}')"
				)
				await assert.rejects(
					client.query("UPDATE adjustment_documents SET document_no='OTHER'"),
					/immutable/
				)
				await client.query(
					"UPDATE adjustment_documents SET print_count=print_count+1,last_printed_at=now()"
				)
				const submissionId = randomUUID(),
					attemptId = randomUUID()
				await client.query(
					"INSERT INTO eis_submissions(id,company_id,invoice_id,document_no,snapshot,payload_hash) VALUES($1,'synthetic-company',41,'000041','{}',$2)",
					[submissionId, "a".repeat(64)]
				)
				await assert.rejects(
					client.query("UPDATE eis_submissions SET snapshot='{\"changed\":true}'"),
					/immutable/
				)
				await client.query(
					"INSERT INTO eis_submission_attempts(id,submission_id,company_id,action,attempt_no,status,started_at) VALUES($1,$2,'synthetic-company','submit',1,'started',now())",
					[attemptId, submissionId]
				)
				await assert.rejects(
					client.query("UPDATE eis_submission_attempts SET code='CHANGED'"),
					/append-only/
				)
				assert.deepEqual(await snapshot(), before)
			}
		)
		await t.test(
			"a disabled evidence trigger is detected and restored without changing financial data",
			async () => {
				await client.query(
					"ALTER TABLE adjustment_documents DISABLE TRIGGER adjustment_document_immutable"
				)
				assert.ok(
					(await inspectModuleSchema(client)).missingGuards.includes(
						"adjustment_documents.adjustment_document_immutable"
					)
				)
				assert.equal((await runModuleSchemaCommand(client, options)).status, "ready")
				assert.deepEqual(await snapshot(), before)
				await assert.rejects(
					client.query("UPDATE adjustment_documents SET adjustment_snapshot='{\"changed\":true}'"),
					/immutable/
				)
			}
		)
		await t.test(
			"unrelated missing application columns remain a visible blocker after the limited repair",
			async () => {
				await client.query("ALTER TABLE customers RENAME COLUMN name TO legacy_name")
				const result = await runModuleSchemaCommand(client, options)
				assert.equal(result.status, "migration_required")
				assert.ok(result.missingColumns.includes("customers.name"))
				await client.query("ALTER TABLE customers RENAME COLUMN legacy_name TO name")
				assert.equal((await inspectModuleSchema(client)).status, "ready")
				assert.deepEqual(await snapshot(), before)
			}
		)
		await t.test(
			"real catalog mismatches in type, nullability and enum labels cannot report ready",
			async () => {
				await client.query(
					"ALTER TABLE customers ALTER COLUMN name TYPE integer USING NULL; ALTER TABLE customers ALTER COLUMN name DROP NOT NULL"
				)
				assert.ok(
					(await inspectModuleSchema(client)).incompatibleColumns.includes("customers.name")
				)
				await client.query(
					"ALTER TABLE customers ALTER COLUMN name TYPE text; ALTER TABLE customers ALTER COLUMN name SET NOT NULL"
				)
				const enumValue = enums.get("backup_status").enumValues[0]
				await execute(
					sql`ALTER TYPE backup_status RENAME VALUE ${sql.raw(`'${enumValue}'`)} TO 'synthetic_missing_label'`
				)
				assert.ok(
					(await inspectModuleSchema(client)).missingEnumValues.includes(
						`backup_status.${enumValue}`
					)
				)
				await execute(
					sql`ALTER TYPE backup_status RENAME VALUE 'synthetic_missing_label' TO ${sql.raw(`'${enumValue}'`)}`
				)
				assert.equal((await inspectModuleSchema(client)).status, "ready")
				assert.deepEqual(await snapshot(), before)
			}
		)
	}
)
