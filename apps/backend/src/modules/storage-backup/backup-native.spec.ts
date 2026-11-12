import { spawnSync } from "node:child_process"
import { createHash, randomUUID } from "node:crypto"
import { mkdir, mkdtemp, readdir, readFile, realpath, rm, stat, writeFile } from "node:fs/promises"
import { createServer } from "node:net"
import { tmpdir } from "node:os"
import path from "node:path"
import { Pool } from "pg"

import {
	runStorageBackupCommand,
	storageBackupExitCode,
	type BackupStorage,
} from "./backup-command"
import { runPrivateProcess, type BackupProcessRunner } from "./backup-process"

jest.mock("@repo/db/client", () => ({
	databaseConnectionOptions: jest.requireActual("../../../../../packages/db/src/connection-options")
		.databaseConnectionOptions,
	createDBClient: jest.fn(),
}))

const bin = process.env.STORAGE_BACKUP_TEST_POSTGRES_BIN
const integration = bin ? describe : describe.skip
const pdf = Buffer.from("%PDF-1.7\nSynthetic recovery copy only.\n%%EOF\n")
const digest = createHash("sha256").update(pdf).digest("hex")
const firstKey = "companies/company-a/supplier-invoices/00000000-0000-4000-8000-000000000001.pdf"
const archiveKey = "documents/company-a/1/invoice/00000000-0000-4000-8000-000000000002.pdf"

integration("full recovery command against a disposable PostgreSQL cluster", () => {
	let directory: string
	let output: string
	let pool: Pool
	let port: number
	let started = false
	let environment: NodeJS.ProcessEnv
	let backfillCalls = 0
	let failRead = false
	const generations = new Map<string, string>()
	const run = (command: string, args: string[]) => {
		const result = spawnSync(path.join(bin!, command), args, { encoding: "utf8" })
		if (result.status !== 0) throw new Error(`Disposable PostgreSQL tool failed: ${command}`)
	}
	const storage: BackupStorage = {
		async listCloudFilesForBackup(prefix) {
			return { keys: [firstKey, archiveKey].filter(key => key.startsWith(prefix)) }
		},
		async backfillLocalFile(key, expectedSha256) {
			backfillCalls++
			if (expectedSha256 && expectedSha256 !== digest) throw new Error("Hash mismatch")
			const existing = generations.get(key)
			const generation = existing ?? randomUUID()
			generations.set(key, generation)
			if (!existing) {
				await pool.query(
					"INSERT INTO storage_mirror_generations(generation,logical_key,operation,sha256,byte_size) VALUES($1,$2,'put',$3,$4)",
					[generation, key, digest, pdf.length]
				)
				await pool.query(
					"INSERT INTO storage_mirror_current(logical_key,generation) VALUES($1,$2)",
					[key, generation]
				)
			}
			return {
				status: existing ? "verified" : "copied",
				generation,
				sha256: digest,
				size: pdf.length,
			}
		},
		async getFile() {
			if (failRead) throw new Error("postgresql://secret:do-not-log@private.example/test")
			return pdf
		},
		async getFileMetadata() {
			return { contentType: "application/pdf", metadata: { originalName: "synthetic.pdf" } }
		},
	}
	const dependencies = {
		storageFactory: () => storage,
		inspectMirror: async () => ({ status: "compatible" as const, version: 2 }),
	}
	beforeAll(async () => {
		directory = await mkdtemp(path.join(await realpath(tmpdir()), "qcas-backup-postgres-"))
		output = path.join(directory, "backups")
		await mkdir(output, { mode: 0o700 })
		const server = createServer()
		await new Promise<void>((resolve, reject) => {
			server.once("error", reject)
			server.listen(0, "127.0.0.1", resolve)
		})
		port = (server.address() as { port: number }).port
		await new Promise<void>((resolve, reject) =>
			server.close(error => (error ? reject(error) : resolve()))
		)
		run("initdb", [
			"-D",
			path.join(directory, "pg"),
			"-A",
			"trust",
			"--no-locale",
			"-U",
			"postgres",
		])
		run("pg_ctl", [
			"-D",
			path.join(directory, "pg"),
			"-l",
			path.join(directory, "postgres.log"),
			"-o",
			`-F -h 127.0.0.1 -p ${port} -k ${directory}`,
			"-w",
			"start",
		])
		started = true
		pool = new Pool({ host: "127.0.0.1", port, user: "postgres", database: "postgres" })
		await pool.query("CREATE DATABASE source")
		await pool.query("CREATE DATABASE restored")
		await pool.end()
		pool = new Pool({ host: "127.0.0.1", port, user: "postgres", database: "source" })
		environment = {
			NODE_ENV: "test",
			DB_SSL_MODE: "disable",
			DB_ALLOW_LOCAL_PLAINTEXT: "true",
			DATABASE_URL: `postgresql://postgres@127.0.0.1:${port}/source`,
			STORAGE_MIRROR_DATABASE_URL: `postgresql://postgres@127.0.0.1:${port}/source`,
			FILE_STORAGE_MODE: "mirror",
			STORAGE_MIRROR_NODE_ID: "synthetic-node",
			AWS_S3_BUCKET_NAME: "app-files",
			AWS_REGION: "ap-southeast-1",
			STORAGE_BACKUP_PG_DUMP: path.join(bin!, "pg_dump"),
			STORAGE_BACKUP_PG_RESTORE: path.join(bin!, "pg_restore"),
		}
		await pool.query(`
			CREATE TABLE companies(id text PRIMARY KEY, legal_name text, ${Array.from({ length: 65 }, (_, index) => `extra_${index} text`).join(",")});
			INSERT INTO companies(id,legal_name) VALUES('company-a','Synthetic company');
			CREATE TABLE ledger(id integer PRIMARY KEY, amount numeric, memo text);
			INSERT INTO ledger VALUES(1,123.45,'Recovery evidence');
			CREATE TABLE attachment(id integer PRIMARY KEY, attachment_key text, payload jsonb);
			CREATE TABLE transaction_documents(storage_key text, pdf_sha256 text, byte_size integer, pdf_bytes bytea);
			CREATE TABLE storage_mirror_generations(generation uuid PRIMARY KEY, logical_key text, operation text, sha256 text, byte_size integer);
			CREATE TABLE storage_mirror_current(logical_key text PRIMARY KEY, generation uuid);
		`)
		await pool.query("INSERT INTO attachment VALUES(1,$1,$2)", [
			firstKey,
			{ notes: "companies/foreign/profile/ignore-this-prose.png" },
		])
		await pool.query("INSERT INTO transaction_documents VALUES($1,$2,$3,$4)", [
			archiveKey,
			digest,
			pdf.length,
			pdf,
		])
	}, 30000)
	afterAll(async () => {
		await pool?.end()
		if (started) run("pg_ctl", ["-D", path.join(directory, "pg"), "-w", "stop"])
		if (directory) await rm(directory, { recursive: true, force: true })
	}, 30000)

	it("previews all references without filesystem or source changes and handles wide tables", async () => {
		const result = await runStorageBackupCommand(
			["--output-root", path.join(directory, "absent-plan-folder")],
			environment,
			dependencies
		)
		expect(result).toMatchObject({
			status: "plan",
			fileCount: 2,
			issueCount: 0,
			existingDataChanged: false,
		})
		expect(backfillCalls).toBe(0)
		await expect(stat(path.join(directory, "absent-plan-folder"))).rejects.toMatchObject({
			code: "ENOENT",
		})
		expect(
			(await pool.query("SELECT count(*)::int AS count FROM storage_mirror_current")).rows[0].count
		).toBe(0)
	})
	it("creates a self-contained private dump and file bundle, then restores the exact exported database snapshot", async () => {
		let insertedAfterSnapshot = false
		const runProcess: BackupProcessRunner = async (command, args, env, timeout) => {
			if (args.some(arg => arg.startsWith("--snapshot=")) && !insertedAfterSnapshot) {
				insertedAfterSnapshot = true
				await pool.query("INSERT INTO ledger VALUES(2,999,'After exported snapshot')")
			}
			return runPrivateProcess(command, args, env, timeout)
		}
		const result = await runStorageBackupCommand(
			["--execute", "--run-id", "complete", "--output-root", output],
			environment,
			{ ...dependencies, runProcess }
		)
		expect(result).toMatchObject({ status: "complete", filesSaved: 2, issueCount: 0 })
		const report = JSON.parse(await readFile(path.join(output, "complete/checkpoint.json"), "utf8"))
		expect(report.database.archiveInventoryVerified).toBe(true)
		for (const file of Object.values(report.files) as Array<{ filename: string }>)
			expect(await readFile(path.join(output, "complete", file.filename))).toEqual(pdf)
		expect((await stat(path.join(output, "complete/checkpoint.json"))).mode & 0o777).toBe(0o600)
		const restoreEnv = {
			PGHOST: "127.0.0.1",
			PGPORT: String(port),
			PGUSER: "postgres",
			PGDATABASE: "restored",
			PGSSLMODE: "disable",
		}
		await runPrivateProcess(
			path.join(bin!, "pg_restore"),
			[
				"--no-owner",
				"--no-privileges",
				"--exit-on-error",
				"--dbname=restored",
				path.join(output, "complete", report.database.filename),
			],
			restoreEnv,
			20000
		)
		const restored = new Pool({ host: "127.0.0.1", port, user: "postgres", database: "restored" })
		try {
			expect((await restored.query("SELECT id,amount::text FROM ledger ORDER BY id")).rows).toEqual(
				[{ id: 1, amount: "123.45" }]
			)
			expect(
				(await restored.query("SELECT count(*)::int AS count FROM storage_mirror_current")).rows[0]
					.count
			).toBe(2)
			expect(
				(await restored.query("SELECT pdf_bytes FROM transaction_documents")).rows[0].pdf_bytes
			).toEqual(pdf)
		} finally {
			await restored.end()
		}
		expect((await pool.query("SELECT count(*)::int AS count FROM ledger")).rows[0].count).toBe(2)
	})
	it("resumes by revalidating current files and keeps prior immutable dumps", async () => {
		const before = (await readdir(path.join(output, "complete"))).filter(name =>
			name.endsWith(".dump")
		)
		const calls = backfillCalls
		const result = await runStorageBackupCommand(
			["--execute", "--resume", "complete", "--output-root", output],
			environment,
			dependencies
		)
		expect(result.status).toBe("complete")
		expect(backfillCalls - calls).toBe(2)
		expect(
			(await readdir(path.join(output, "complete"))).filter(name => name.endsWith(".dump"))
		).toHaveLength(before.length + 1)
	})
	it("rejects a changed source or malformed checkpoint without modifying its evidence", async () => {
		const filename = path.join(output, "complete/checkpoint.json")
		const original = await readFile(filename)
		const changed = { ...JSON.parse(original.toString()), binding: "another-data-source" }
		await writeFile(filename, JSON.stringify(changed), { mode: 0o600 })
		const wrong = await readFile(filename)
		await expect(
			runStorageBackupCommand(
				["--execute", "--resume", "complete", "--output-root", output],
				environment,
				dependencies
			)
		).rejects.toThrow("BINDING_MISMATCH")
		expect(await readFile(filename)).toEqual(wrong)
		await writeFile(filename, JSON.stringify({ ...changed, issues: null }), { mode: 0o600 })
		const malformed = await readFile(filename)
		await expect(
			runStorageBackupCommand(
				["--execute", "--resume", "complete", "--output-root", output],
				environment,
				dependencies
			)
		).rejects.toThrow("BINDING_MISMATCH")
		expect(await readFile(filename)).toEqual(malformed)
		await writeFile(filename, original)
	})
	it("reports incomplete file copies with a nonzero command exit status while still preserving database data", async () => {
		failRead = true
		try {
			const result = await runStorageBackupCommand(
				["--execute", "--run-id", "incomplete", "--output-root", output],
				environment,
				dependencies
			)
			expect(result).toMatchObject({ status: "incomplete", issueCount: expect.any(Number) })
			expect(storageBackupExitCode(result)).toBe(2)
			const report = await readFile(path.join(output, "incomplete/checkpoint.json"), "utf8")
			expect(report).not.toContain("do-not-log")
			expect(JSON.parse(report).database.archiveInventoryVerified).toBe(true)
		} finally {
			failRead = false
		}
	})
	it("backs up the database before mirror setup without constructing any storage service", async () => {
		const storageFactory = jest.fn(() => {
			throw new Error("Must not construct S3")
		})
		const result = await runStorageBackupCommand(
			["--database-only", "--execute", "--run-id", "before-mirror", "--output-root", output],
			{ ...environment, FILE_STORAGE_MODE: "cloud", STORAGE_MIRROR_DATABASE_URL: undefined },
			{ storageFactory }
		)
		expect(result).toMatchObject({ status: "complete", coverage: "database-only", filesSaved: 0 })
		expect(storageFactory).not.toHaveBeenCalled()
	})
	it("refuses a backup writer different from the mirror destination before touching the folder", async () => {
		await expect(
			runStorageBackupCommand(
				["--execute", "--output-root", output],
				{
					...environment,
					STORAGE_BACKUP_DATABASE_URL: `postgresql://postgres@127.0.0.1:${port}/other`,
				},
				dependencies
			)
		).rejects.toThrow("DESTINATION_MISMATCH")
	})
})
