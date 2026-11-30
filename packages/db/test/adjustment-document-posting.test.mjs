import assert from "node:assert/strict"
import { spawn } from "node:child_process"
import { existsSync, realpathSync } from "node:fs"
import { mkdtemp, readFile, rm } from "node:fs/promises"
import net from "node:net"
import { tmpdir } from "node:os"
import { basename, dirname, isAbsolute, join, relative, resolve } from "node:path"
import test from "node:test"
import vm from "node:vm"
import * as operators from "drizzle-orm"
import { drizzle } from "drizzle-orm/node-postgres"
import { getTableConfig } from "drizzle-orm/pg-core"
import pg from "pg"
import ts from "typescript"

import { adaptInvoiceTableSql } from "../dist/invoice-schema.js"
import * as schema from "../dist/schema.js"

const prefix = "adjustment-document-private-postgres-"
const bin =
	process.platform === "win32" ? "C:/Program Files/PostgreSQL/18/bin" : "/usr/lib/postgresql/18/bin"
const binary = name => join(bin, `${name}${process.platform === "win32" ? ".exe" : ""}`)
const available = ["initdb", "pg_ctl"].every(name => existsSync(binary(name)))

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

async function loadFactory() {
	const file = new URL(
		"../../../apps/backend/src/modules/v1/adjustment-documents/adjustment-document.factory.ts",
		import.meta.url
	)
	const source = await readFile(file, "utf8")
	const output = ts.transpileModule(source, {
		compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS },
	}).outputText
	const module = { exports: {} }
	const dependencies = {
		"@nestjs/common": {
			BadRequestException: class extends Error {},
			NotFoundException: class extends Error {},
		},
		"drizzle-orm": operators,
		"@repo/db/schema": schema,
	}
	vm.runInNewContext(
		output,
		{
			module,
			exports: module.exports,
			Date,
			Number,
			String,
			Promise,
			require: name => {
				assert.ok(Object.hasOwn(dependencies, name), `Unexpected factory dependency: ${name}`)
				return dependencies[name]
			},
		},
		{ filename: file.pathname }
	)
	return module.exports
}

test(
	"adjustment posting uses final numbering with the production immutability trigger",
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
			pool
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
			await pool?.end()
			assertOwned()
			if (started || existsSync(join(data, "postmaster.pid")))
				await run("pg_ctl", ["-D", data, "-m", "fast", "-w", "-t", "30", "stop"])
			assert.ok(!existsSync(join(data, "postmaster.pid")))
			assertOwned()
			await rm(directory, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 })
			assert.ok(!existsSync(directory))
		})
		// Only this fresh loopback database is used. Never load app environments or clients.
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
			`-h 127.0.0.1 -p ${port} -F -c max_connections=8`,
		])
		started = true
		pool = new pg.Pool({
			host: "127.0.0.1",
			port,
			database: "postgres",
			user: "postgres",
			password: "",
			ssl: false,
			max: 4,
			connectionTimeoutMillis: 10_000,
			query_timeout: 10_000,
			options: "-c timezone=UTC",
		})
		const identity = (
			await pool.query(
				"SELECT current_setting('data_directory') AS directory,host(inet_server_addr()) AS host,inet_server_port() AS port"
			)
		).rows[0]
		assert.equal(realpathSync(identity.directory), realpathSync(data))
		assert.equal(identity.host, "127.0.0.1")
		assert.equal(identity.port, port)
		await pool.query(
			"CREATE TABLE companies(id text PRIMARY KEY); CREATE TABLE users(id text PRIMARY KEY); CREATE TABLE sales_invoice(id integer PRIMARY KEY)"
		)
		for (const table of [
			schema.auditLogs,
			schema.branches,
			schema.customers,
			schema.glJournalEntries,
			schema.looseleafSourceDocuments,
			schema.posTerminals,
			schema.salesInvoiceLines,
		]) {
			const config = getTableConfig(table)
			const columns = config.columns.map(
				column =>
					`"${column.name}" ${column.enumValues?.length ? "text" : column.getSQLType() + "[]".repeat(column.dimensions ?? 0)}${column.name === "id" ? " PRIMARY KEY" : ""}`
			)
			await pool.query(`CREATE TABLE "${config.name}" (${columns.join(",")})`)
		}
		const migration = adaptInvoiceTableSql(
			await readFile(
				new URL("../src/migrations/20260828120000_add_adjustment_documents.sql", import.meta.url),
				"utf8"
			)
		)
		await pool.query(migration)
		await pool.query(migration)
		await pool.query(`INSERT INTO companies(id) VALUES('company-a'); INSERT INTO users(id) VALUES('actor'); INSERT INTO sales_invoice(id) VALUES(5);
		INSERT INTO customers(id,company_id,name,tin,address) VALUES(1,'company-a','Synthetic customer','synthetic','Synthetic address');
		INSERT INTO branches(id,company_id,code,name,address) VALUES(1,'company-a','A','Synthetic branch','Synthetic address');
		INSERT INTO pos_terminals(id,branch_id,terminal_code,machine_identification_no) VALUES(1,1,'TEST','TEST');
		INSERT INTO sales_invoice_line(id,sales_invoice_id,line_no,description,quantity,unit_price,gross_amount,discount_amount,output_vat_amount,net_amount) VALUES(1,5,1,'Synthetic service',1,100,100,0,0,100);`)
		const db = drizzle({ client: pool })
		const { createPostedAdjustmentDocument } = await loadFactory()
		const input = (documentType = "refund", sourceRecordId = 6) => ({
			companyId: "company-a",
			branchId: 1,
			terminalId: 1,
			sourceModule:
				documentType === "void"
					? "void-transactions"
					: documentType === "sales_return"
						? "sales-returns"
						: "refund-transactions",
			sourceRecordId,
			documentType,
			originalInvoice: {
				id: 5,
				companyId: "company-a",
				branchId: 1,
				terminalId: 1,
				customerId: 1,
				invoiceNo: "000005",
				receiptNo: "000005",
				transactionNo: "TXN-5",
				documentType: "sales_invoice",
				transactionDate: new Date("2026-01-01T00:00:00Z"),
				grossAmount: "100.00",
				discountAmount: "0.00",
				outputVatAmount: "0.00",
				netAmount: "100.00",
			},
			journalEntryId: 10,
			issuedById: "actor",
			approvedById: "actor",
			reason: "Synthetic adjustment",
			adjustmentAmount: "20.00",
			outputVatAmount: "0.00",
			resultingBalance: "80.00",
		})
		const reset = async () => {
			await pool.query(`TRUNCATE adjustment_documents,audit_logs,gl_journal_entries,looseleaf_source_documents RESTART IDENTITY;
			INSERT INTO gl_journal_entries(id,company_id,branch_id,reference_no,source_reference) VALUES(10,'company-a',1,'JE-10','Original journal');
			INSERT INTO looseleaf_source_documents(id,company_id,branch_id,source_module,source_record_id,description) VALUES(1,'company-a',1,'refund-transactions','6','Original book');`)
		}
		for (const kind of ["void", "refund", "sales_return"])
			await t.test(
				`${kind} inserts its final serial and original-invoice evidence without an immutable update`,
				async () => {
					await reset()
					const result = await db.transaction(tx => createPostedAdjustmentDocument(tx, input(kind)))
					const record = (await pool.query("SELECT * FROM adjustment_documents")).rows[0]
					assert.equal(result.id, 1)
					assert.equal(result.documentNo, `ADJ-${record.issued_at.getFullYear()}-000001`)
					assert.equal(record.document_no, result.documentNo)
					assert.equal(record.document_type, kind)
					assert.equal(record.original_document_no, "000005")
					assert.equal(record.original_snapshot.customer.name, "Synthetic customer")
					assert.equal(record.adjustment_snapshot.adjustmentAmount, "20.00")
					assert.equal((await pool.query("SELECT count(*)::int AS n FROM audit_logs")).rows[0].n, 1)
				}
			)
		await t.test(
			"number, snapshots and deletion stay protected while print metadata remains writable",
			async () => {
				for (const query of [
					"UPDATE adjustment_documents SET document_no='OTHER'",
					"UPDATE adjustment_documents SET adjustment_snapshot='{}'::jsonb",
					"DELETE FROM adjustment_documents",
				])
					await assert.rejects(pool.query(query), /immutable|cannot be deleted/)
				await pool.query(
					"UPDATE adjustment_documents SET print_count=print_count+1,last_printed_at=now(),last_exported_at=now()"
				)
				assert.equal(
					(await pool.query("SELECT print_count FROM adjustment_documents")).rows[0].print_count,
					1
				)
			}
		)
		await t.test(
			"caller rollback removes evidence and linked mutations without reusing the reserved serial",
			async () => {
				await reset()
				await assert.rejects(
					db.transaction(async tx => {
						await createPostedAdjustmentDocument(tx, input())
						throw new Error("synthetic posting failure")
					}),
					/synthetic posting failure/
				)
				assert.equal(
					(await pool.query("SELECT count(*)::int AS n FROM adjustment_documents")).rows[0].n,
					0
				)
				assert.equal((await pool.query("SELECT count(*)::int AS n FROM audit_logs")).rows[0].n, 0)
				assert.equal(
					(await pool.query("SELECT source_reference FROM gl_journal_entries WHERE id=10")).rows[0]
						.source_reference,
					"Original journal"
				)
				assert.equal(
					(await pool.query("SELECT description FROM looseleaf_source_documents WHERE id=1"))
						.rows[0].description,
					"Original book"
				)
				const result = await db.transaction(tx => createPostedAdjustmentDocument(tx, input()))
				assert.equal(result.id, 2)
				assert.match(result.documentNo, /-000002$/)
			}
		)
		await t.test(
			"concurrent postings get distinct final numbers and a duplicate source cannot create second evidence",
			async () => {
				await reset()
				const results = await Promise.all(
					[6, 7].map(sourceId =>
						db.transaction(tx => createPostedAdjustmentDocument(tx, input("refund", sourceId)))
					)
				)
				assert.equal(new Set(results.map(row => row.id)).size, 2)
				assert.equal(new Set(results.map(row => row.documentNo)).size, 2)
				assert.ok(results.every(row => /^ADJ-\d{4}-\d{6}$/.test(row.documentNo)))
				await assert.rejects(
					db.transaction(tx => createPostedAdjustmentDocument(tx, input())),
					error => error.cause?.code === "23505"
				)
				assert.equal(
					(await pool.query("SELECT count(*)::int AS n FROM adjustment_documents")).rows[0].n,
					2
				)
			}
		)
	}
)
