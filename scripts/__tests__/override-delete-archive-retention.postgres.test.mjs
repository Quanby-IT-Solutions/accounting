import assert from "node:assert/strict"
import { createHash } from "node:crypto"
import { readFileSync } from "node:fs"
import { createRequire } from "node:module"
import test from "node:test"

import { inspectDocumentArchiveSchema } from "../../apps/backend/src/modules/document-archive/schema-command.ts"
import {
	inspectOverrideDeleteRetentionSchema,
	runOverrideDeleteSchemaCommand,
} from "../../apps/backend/src/modules/v1/accounting-override-delete/schema-command.ts"
import { adaptInvoiceTableSql } from "../../packages/db/src/invoice-schema.ts"

const require = createRequire(new URL("../../packages/db/package.json", import.meta.url))
const { Client } = require("pg")
const { PgDialect } = require("drizzle-orm/pg-core")
// Opt in only to a disposable loopback PostgreSQL instance. Never read .env or
// DATABASE_URL, accept caller URLs, or connect to a deployment database.
const port = process.env.OVERRIDE_DELETE_TEST_PORT
const oldMigration = adaptInvoiceTableSql(
	readFileSync(
		new URL(
			"../../packages/db/src/migrations/20261103130000_transaction_document_archive.sql",
			import.meta.url
		),
		"utf8"
	)
)
const retention = readFileSync(
	new URL(
		"../../packages/db/src/migrations/20261116160000_override_delete_archive_retention.sql",
		import.meta.url
	),
	"utf8"
)

test(
	"PostgreSQL retains immutable archive bytes and source identity after authorized parent deletion",
	{ skip: !port, timeout: 30000 },
	async t => {
		assert.match(port, /^[0-9]{1,5}$/)
		assert.ok(Number(port) >= 1024 && Number(port) <= 65535)
		const database = `override_delete_retention_test_${process.pid}`
		const configuration = {
			host: "127.0.0.1",
			port: Number(port),
			user: "postgres",
			connectionTimeoutMillis: 5000,
		}
		const admin = new Client({ ...configuration, database: "postgres" })
		let client
		try {
			await admin.connect()
			await admin.query(`CREATE DATABASE "${database}"`)
			client = new Client({ ...configuration, database })
			await client.connect()
			await client.query(`
		 CREATE TABLE companies(id text PRIMARY KEY);
		 CREATE TABLE sales_invoice(id integer PRIMARY KEY,company_id text NOT NULL REFERENCES companies(id));
		 CREATE TABLE sales_payments(id integer PRIMARY KEY,sales_invoice_id integer NOT NULL REFERENCES sales_invoice(id) ON DELETE CASCADE);
		 INSERT INTO companies VALUES('synthetic-a'),('synthetic-b');
		 INSERT INTO sales_invoice VALUES(1,'synthetic-a'),(2,'synthetic-b');
		 INSERT INTO sales_payments VALUES(10,1);
		`)
			await client.query(oldMigration)
			const bytes = Buffer.from("%PDF-synthetic-retained-evidence")
			const sha = createHash("sha256").update(bytes).digest("hex")
			await client.query(
				`
		 INSERT INTO transaction_documents(id,company_id,invoice_id,payment_id,kind,event,document_number,storage_key,snapshot,status,pdf_bytes,pdf_sha256,byte_size,ready_at)
		 VALUES('00000000-0000-4000-8000-000000000001','synthetic-a',1,NULL,'invoice','invoice_posted','SYNTHETIC-1','documents/synthetic-a/1/invoice/one.pdf','{"original":true}','pending',NULL,NULL,NULL,NULL),
		 ('00000000-0000-4000-8000-000000000002','synthetic-a',1,10,'payment-receipt','payment_posted','PAY-SYNTHETIC','documents/synthetic-a/1/payment-receipt/two.pdf','{"original":true}','ready',$1,$2,$3,now()),
		 ('00000000-0000-4000-8000-000000000003','synthetic-b',2,NULL,'invoice','invoice_posted','SYNTHETIC-2','documents/synthetic-b/2/invoice/three.pdf','{"original":true}','pending',NULL,NULL,NULL,NULL)
		`,
				[bytes, sha, bytes.length]
			)
			const rows = async () =>
				(
					await client.query(
						"SELECT to_jsonb(d) AS record FROM transaction_documents d ORDER BY id"
					)
				).rows
			const guard = async () =>
				(
					await client.query(
						"SELECT pg_get_functiondef('public.protect_transaction_document_snapshot()'::regprocedure) AS body"
					)
				).rows[0].body
			const originalRows = await rows()
			const originalGuard = await guard()
			const executor = {
				execute: statement => {
					const q = new PgDialect().sqlToQuery(statement)
					return client.query(q.sql, q.params)
				},
			}
			const environment = {
				DATABASE_URL: `postgresql://postgres@127.0.0.1:${port}/${database}`,
				NODE_ENV: "test",
				DB_SSL_MODE: "disable",
				DB_ALLOW_LOCAL_PLAINTEXT: "true",
			}

			await t.test(
				"default inspection is read only and old FKs still block source deletion",
				async () => {
					assert.deepEqual(
						await runOverrideDeleteSchemaCommand(["--expected-database", database], environment),
						{ status: "migration-required", applied: false }
					)
					await assert.rejects(client.query("DELETE FROM sales_payments WHERE id=10"), {
						code: "23503",
					})
					await assert.rejects(client.query("DELETE FROM sales_invoice WHERE id=1"), {
						code: "23503",
					})
					assert.deepEqual(await rows(), originalRows)
					assert.equal(await guard(), originalGuard)
				}
			)

			await t.test("wrong database is refused before any DDL", async () => {
				await assert.rejects(
					runOverrideDeleteSchemaCommand(
						["--expected-database", "not_the_synthetic_database", "--apply"],
						environment
					),
					/UNEXPECTED_DATABASE/
				)
				assert.equal((await inspectOverrideDeleteRetentionSchema(executor)).ready, false)
			})

			await t.test(
				"retention migration removes exactly source FKs without changing archive evidence or guard",
				async () => {
					assert.deepEqual(
						await runOverrideDeleteSchemaCommand(
							["--expected-database", database, "--apply"],
							environment
						),
						{ status: "compatible", applied: true }
					)
					assert.deepEqual(await rows(), originalRows)
					assert.equal(await guard(), originalGuard)
					assert.equal((await inspectOverrideDeleteRetentionSchema(executor)).ready, true)
					const fks = (
						await client.query(
							"SELECT conname FROM pg_constraint WHERE conrelid='transaction_documents'::regclass AND contype='f'"
						)
					).rows
					assert.deepEqual(
						fks.map(row => row.conname),
						["transaction_documents_company_id_companies_id_fk"]
					)
				}
			)

			await t.test(
				"parent deletion retains all document IDs, snapshots, bytes and the other company's records",
				async () => {
					await client.query("BEGIN")
					await client.query("DELETE FROM sales_payments WHERE id=10")
					await client.query("DELETE FROM sales_invoice WHERE id=1 AND company_id='synthetic-a'")
					await client.query("COMMIT")
					assert.deepEqual(await rows(), originalRows)
					assert.deepEqual((await client.query("SELECT * FROM sales_invoice")).rows, [
						{ id: 2, company_id: "synthetic-b" },
					])
					await assert.rejects(client.query("DELETE FROM companies WHERE id='synthetic-a'"), {
						code: "23503",
					})
				}
			)

			await t.test(
				"immutable DELETE, identity and ready-content guards still reject direct mutation",
				async () => {
					for (const statement of [
						"DELETE FROM transaction_documents WHERE invoice_id=1",
						"UPDATE transaction_documents SET invoice_id=999 WHERE invoice_id=1",
						"UPDATE transaction_documents SET payment_id=999 WHERE payment_id=10",
						"UPDATE transaction_documents SET snapshot='{}'::jsonb WHERE invoice_id=1",
						"UPDATE transaction_documents SET attempts=attempts+1 WHERE status='ready'",
					])
						await assert.rejects(client.query(statement), /immutable|cannot be deleted/)
					assert.deepEqual(await rows(), originalRows)
				}
			)

			await t.test(
				"rerunning old archive installation does not recreate inline FKs on the existing table",
				async () => {
					await client.query(oldMigration)
					assert.equal((await inspectDocumentArchiveSchema(client)).status, "compatible")
					assert.equal((await inspectOverrideDeleteRetentionSchema(executor)).ready, true)
					assert.deepEqual(await rows(), originalRows)
					assert.equal(await guard(), originalGuard)
					assert.deepEqual(
						await runOverrideDeleteSchemaCommand(
							["--expected-database", database, "--apply"],
							environment
						),
						{ status: "compatible", applied: false }
					)
				}
			)

			await t.test(
				"unexpected source FK targets abort migration and retain their constraints",
				async () => {
					await client.query(
						"CREATE TABLE other_source(id integer PRIMARY KEY); INSERT INTO other_source VALUES(1),(2); ALTER TABLE transaction_documents ADD CONSTRAINT unexpected_invoice_fk FOREIGN KEY(invoice_id) REFERENCES other_source(id) ON DELETE RESTRICT"
					)
					assert.equal((await inspectOverrideDeleteRetentionSchema(executor)).incompatible, true)
					await assert.rejects(
						runOverrideDeleteSchemaCommand(
							["--expected-database", database, "--apply"],
							environment
						),
						/INCOMPATIBLE/
					)
					await assert.rejects(client.query(retention), /FOREIGN_KEY_INCOMPATIBLE/)
					await client.query("ROLLBACK")
					assert.equal(
						(
							await client.query(
								"SELECT count(*)::integer AS n FROM pg_constraint WHERE conrelid='transaction_documents'::regclass AND conname='unexpected_invoice_fk'"
							)
						).rows[0].n,
						1
					)
					assert.deepEqual(await rows(), originalRows)
				}
			)
		} finally {
			await client?.end()
			await admin.query(`DROP DATABASE IF EXISTS "${database}" WITH (FORCE)`).catch(() => {})
			await admin.end()
		}
	}
)
