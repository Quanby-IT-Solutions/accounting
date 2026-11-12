import { createHash } from "node:crypto"
import { mkdir, mkdtemp, readFile, realpath, rm, stat, symlink, writeFile } from "node:fs/promises"
import { tmpdir } from "node:os"
import path from "node:path"

import { classifyFileReference, FileInventory, parseBackupArguments } from "./backup-model"
import {
	dumpDatabase,
	privateDirectory,
	privateJson,
	type BackupProcessRunner,
} from "./backup-process"

const config = {
	bucket: "app-files",
	region: "ap-southeast-1",
	appUrl: "https://accounting.example.test",
}
const key = "companies/company-a/profile/asset.png"

describe("local recovery backup configuration and reference policy", () => {
	it("defaults to a read-only plan and requires explicit execution to resume", () => {
		expect(parseBackupArguments([], {})).toMatchObject({
			execute: false,
			databaseOnly: false,
			outputRoot: "/data/backups",
		})
		expect(
			parseBackupArguments(["--database-only", "--execute", "--run-id", "before-mirror"], {})
		).toMatchObject({ execute: true, databaseOnly: true, resume: false, runId: "before-mirror" })
		expect(() => parseBackupArguments(["--resume", "old"], {})).toThrow("REQUIRES_EXECUTE")
	})
	it.each([
		{ args: ["--force"] },
		{ args: ["--execute", "--execute"] },
		{ args: ["--run-id", "../escape"] },
		{ args: ["--output-root", "/"] },
		{ args: ["--output-root", "relative"] },
		{ args: ["--run-id", "a", "--resume", "b"] },
	])("rejects unsafe or ambiguous arguments: %j", ({ args }) => {
		expect(() => parseBackupArguments(args, {})).toThrow()
	})
	it.each([
		[key, "storage_key"],
		[`https://app-files.s3.amazonaws.com/${key}?X-Amz-Signature=private`, "logoUrl"],
		[`https://app-files.s3.ap-southeast-1.amazonaws.com/${key}`, "attachmentUrl"],
		[`https://s3.ap-southeast-1.amazonaws.com/app-files/${key}`, "pdfUrl"],
		[`/upload/file?key=${encodeURIComponent(key)}`, "image"],
		[`https://accounting.example.test/upload/file?key=${encodeURIComponent(key)}`, "image"],
	])("recognizes only configured persisted file references: %s", (value, field) => {
		expect(classifyFileReference(value, field, config)).toEqual({ kind: "key", key })
	})
	it("never treats prose, unknown same-bucket projects, lookalike hosts or double-encoded paths as app files", () => {
		expect(classifyFileReference(key, "notes", config)).toEqual({ kind: "irrelevant" })
		expect(
			classifyFileReference(
				"https://app-files.s3.amazonaws.com/another-project/file.pdf",
				"fileUrl",
				config
			).kind
		).toBe("invalid")
		expect(
			classifyFileReference(
				`https://app-files.s3.amazonaws.com.evil.test/${key}`,
				"logoUrl",
				config
			).kind
		).toBe("external")
		expect(
			classifyFileReference(
				`https://app-files.s3.amazonaws.com/${key.replace("company-a", "%252e%252e")}`,
				"logoUrl",
				config
			).kind
		).toBe("invalid")
		expect(
			classifyFileReference(
				"https://user:private@app-files.s3.amazonaws.com/file.pdf",
				"fileUrl",
				config
			).kind
		).toBe("invalid")
	})
	it("restricts scoped keys to companies in this database while accepting persisted legacy uploads", () => {
		const inventory = new FileInventory(config)
		inventory.companyIds.push("company-a")
		inventory.row(
			{
				logoUrl: `https://app-files.s3.amazonaws.com/${key}`,
				notes: "supplier-invoices/unrelated.pdf",
				attachment: { key: "supplier-invoices/legacy.pdf", contentType: "application/pdf" },
				image: "https://external.test/avatar.jpg",
				proof: { key: "companies/foreign/proof/a.pdf" },
			},
			"records"
		)
		expect([...inventory.files.keys()]).toEqual([key, "supplier-invoices/legacy.pdf"])
		expect(inventory.issues.map(issue => issue.code)).toEqual([
			"EXTERNAL_FILE_REFERENCE",
			"UNOWNED_STORAGE_REFERENCE",
		])
		expect(JSON.stringify(inventory.issues)).not.toContain("https://external")
	})
	it("reports external and unsupported references inside structured attachments without fetching them", () => {
		const inventory = new FileInventory(config)
		inventory.companyIds.push("company-a")
		inventory.row(
			{
				attachments: [
					{ url: "https://external.test/private.pdf" },
					{ key: "other-project/private.pdf" },
				],
			},
			"records"
		)
		expect(inventory.files.size).toBe(0)
		expect(inventory.issues.map(issue => issue.code)).toEqual([
			"EXTERNAL_FILE_REFERENCE",
			"UNSUPPORTED_FILE_REFERENCE",
		])
		expect(JSON.stringify(inventory.issues)).not.toContain("https://external")
	})
	it("reports conflicting immutable hashes, sizes and generations instead of silently accepting them", () => {
		const inventory = new FileInventory(config)
		inventory.companyIds.push("company-a")
		inventory.add(key, "first", "a".repeat(64), 10, "generation-a")
		inventory.add(key, "second", "b".repeat(64), 11, "generation-b")
		inventory.add(key, "invalid", undefined, -1)
		expect(inventory.issues.map(issue => issue.code)).toEqual([
			"CONFLICTING_FILE_HASH",
			"CONFLICTING_FILE_SIZE",
			"CONFLICTING_FILE_GENERATION",
			"INVALID_FILE_SIZE",
		])
	})
})

describe("private backup files and PostgreSQL process safety", () => {
	let directory: string
	beforeEach(async () => {
		directory = await mkdtemp(path.join(await realpath(tmpdir()), "qcas-backup-unit-"))
	})
	afterEach(async () => {
		await rm(directory, { recursive: true, force: true })
	})
	it("refuses symlink and public output roots rather than adopting them", async () => {
		const target = path.join(directory, "public")
		await mkdir(target, { mode: 0o755 })
		await expect(privateDirectory(target)).rejects.toThrow("NOT_PRIVATE")
		await symlink(target, path.join(directory, "link"))
		await expect(privateDirectory(path.join(directory, "link"))).rejects.toThrow("UNSAFE_DIRECTORY")
	})
	it("writes private durable JSON and passes credentials only through child environment", async () => {
		await privateJson(path.join(directory, "report.json"), { status: "private" })
		expect((await stat(path.join(directory, "report.json"))).mode & 0o777).toBe(0o600)
		const calls: Array<{ command: string; args: string[]; env: NodeJS.ProcessEnv }> = []
		const bytes = Buffer.alloc(250, 7)
		const run: BackupProcessRunner = async (command, args, env) => {
			calls.push({ command, args, env })
			if (args[0] === "--version") return { output: `${command} (PostgreSQL) 17.7` }
			const file = args.find(argument => argument.startsWith("--file="))
			if (file) await writeFile(file.slice(7), bytes)
			return { output: "private archive inventory" }
		}
		const result = await dumpDatabase({
			connection: {
				connectionString: "postgresql://operator:super-secret@localhost:5555/example",
				ssl: false,
			},
			snapshot: "00000003-00000001-1",
			serverVersion: 160015,
			directory,
			environment: {},
			runProcess: run,
		})
		expect(result).toMatchObject({
			bytes: 250,
			sha256: createHash("sha256").update(bytes).digest("hex"),
			archiveInventoryVerified: true,
		})
		expect(await readFile(path.join(directory, result.filename))).toEqual(bytes)
		expect(
			calls.some(call => call.args.some(argument => /super-secret|postgresql:/.test(argument)))
		).toBe(false)
		expect(
			calls.find(call => call.args.some(argument => argument.startsWith("--snapshot=")))?.env
		).toMatchObject({
			PGPASSWORD: "super-secret",
			PGHOST: "localhost",
			PGDATABASE: "example",
			PGSSLMODE: "disable",
			PGOPTIONS: "-c default_transaction_read_only=on",
		})
	})
	it("refuses incompatible PostgreSQL clients before dumping", async () => {
		const run: BackupProcessRunner = async () => ({ output: "pg_dump (PostgreSQL) 15.4" })
		await expect(
			dumpDatabase({
				connection: { connectionString: "postgresql://x@localhost/db", ssl: false },
				snapshot: "a-b-1",
				serverVersion: 160015,
				directory,
				environment: {},
				runProcess: run,
			})
		).rejects.toThrow("INCOMPATIBLE")
	})
})
