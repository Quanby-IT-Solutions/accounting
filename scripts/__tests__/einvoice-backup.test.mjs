import assert from "node:assert/strict"
import { spawnSync } from "node:child_process"
import {
	chmod,
	cp,
	link,
	lstat,
	mkdir,
	mkdtemp,
	readdir,
	readFile,
	realpath,
	rm,
	symlink,
	unlink,
	writeFile,
} from "node:fs/promises"
import os from "node:os"
import path from "node:path"
import test from "node:test"
import { fileURLToPath } from "node:url"
import { PGlite } from "@electric-sql/pglite"

import {
	backupCapture,
	main,
	prepareCapture,
	recoverFiles,
	spawnRestic,
	validateCapture,
} from "../einvoice-backup.mjs"
import {
	captureIdentity,
	logicalPath,
	parseManifest,
	sha256,
	within,
} from "../lib/einvoice-backup-capture.mjs"

const ID = "e0711328-75f6-4ce3-8cd5-d1462885674a",
	SNAPSHOT = "a".repeat(64)
const now = new Date("2026-12-02T12:00:00.000Z"),
	capturedAt = "2026-12-02T11:00:00.000Z"
const RESTIC = process.env.EINVOICE_TEST_RESTIC_BIN

async function fixture(t, { rootBase = os.tmpdir() } = {}) {
	const root = await mkdtemp(path.join(await realpath(rootBase), "qei015-test-"))
	await chmod(root, 0o700)
	t.after(async () => {
		// Only this test's newly-created, isolated root. Restore directory write bits first.
		async function writable(directory) {
			for (const entry of await readdir(directory, { withFileTypes: true }))
				if (entry.isDirectory()) await writable(path.join(directory, entry.name))
			await chmod(directory, 0o700)
		}
		await writable(root)
		await rm(root, { recursive: true, force: true })
	})
	const sources = [],
		roles = ["database", "original-pdfs", "repaired-pdfs", "attachments"]
	for (const role of roles) {
		const source = path.join(root, role === "database" ? "input.dump" : role)
		if (role === "database")
			await writeFile(source, "synthetic full shared database bytes", { mode: 0o600 })
		else {
			await mkdir(source, { mode: 0o700 })
			await writeFile(path.join(source, `${role}.txt`), `synthetic ${role}`, { mode: 0o600 })
		}
		sources.push({ role, path: source })
	}
	const plan = path.join(root, "source-plan.json")
	await writeFile(
		plan,
		JSON.stringify({ version: 1, databaseScope: "full-shared-database", sources }),
		{ mode: 0o600 }
	)
	const repository = path.join(root, "repository"),
		repositoryFile = path.join(root, "repo.config"),
		passwordFile = path.join(root, "repo.pass")
	await mkdir(repository, { mode: 0o700 })
	await writeFile(repositoryFile, `${repository}\n`, { mode: 0o600 })
	await writeFile(passwordFile, "synthetic-only-fixture-password\n", { mode: 0o600 })
	const env = {
		EINVOICE_RESTIC_BIN: process.execPath,
		RESTIC_REPOSITORY_FILE: repositoryFile,
		RESTIC_PASSWORD_FILE: passwordFile,
		LANG: "C",
	}
	const options = {
		sources: plan,
		target: path.join(root, "capture"),
		captureId: ID,
		capturedAt,
		consistencyReference: "Synthetic fixture only - operator consistency remains unverified",
	}
	return { root, sources, plan, repository, repositoryFile, passwordFile, env, options }
}
async function prepared(t, options) {
	const f = await fixture(t, options)
	return { ...f, capture: await prepareCapture(f.options, { now, env: f.env }) }
}
async function sealedEdit(root, logical, operation) {
	const file = path.join(root, logical),
		parent = path.dirname(file)
	await chmod(root, 0o700)
	await chmod(parent, 0o700)
	try {
		await chmod(file, 0o600)
	} catch {}
	await operation(file)
	try {
		const stat = await lstat(file)
		if (!stat.isSymbolicLink()) await chmod(file, stat.isDirectory() ? 0o500 : 0o400)
	} catch {}
	await chmod(parent, 0o500)
	await chmod(root, 0o500)
}
function fakeRestic(capture, hook) {
	const calls = []
	const runner = async (args, options) => {
		calls.push({ args, options })
		await hook?.(args, options)
		const command = args[1]
		if (command === "backup")
			return { code: 0, stdout: JSON.stringify({ message_type: "summary", snapshot_id: SNAPSHOT }) }
		if (command === "snapshots")
			return {
				code: 0,
				stdout: JSON.stringify([
					{
						id: SNAPSHOT,
						hostname: "quanby-e-invoicing",
						paths: [capture.capture],
						tags: [`capture:${ID}`],
					},
				]),
			}
		if (command === "dump")
			return { code: 0, stdout: await readFile(path.join(capture.capture, "manifest.json")) }
		if (command === "restore") {
			const target = args[args.indexOf("--target") + 1]
			await cp(capture.capture, target, {
				recursive: true,
				force: false,
				errorOnExist: false,
				preserveTimestamps: true,
			})
			return { code: 0, stdout: "restored" }
		}
		if (command === "check") return { code: 0, stdout: "checked" }
		throw new Error("Unexpected command")
	}
	return { runner, calls }
}

test("prepares a complete private read-only joint capture with exact hashes and unverified attestation", async t => {
	const f = await prepared(t)
	assert.equal(f.capture.fileCount, 4)
	assert.equal(f.capture.captureId, ID)
	assert.equal(f.capture.manifest.consistencyAttestation.status, "unverified")
	assert.deepEqual(f.capture.manifest.files.map(file => file.role).sort(), [
		"attachments",
		"database",
		"original-pdfs",
		"repaired-pdfs",
	])
	for (const file of f.capture.manifest.files) {
		const bytes = await readFile(path.join(f.capture.capture, file.path))
		assert.equal(file.sha256, sha256(bytes))
		assert.equal(file.size, bytes.length)
		assert.equal((await lstat(path.join(f.capture.capture, file.path))).mode & 0o777, 0o400)
	}
	assert.equal((await lstat(f.capture.capture)).mode & 0o777, 0o500)
	assert.equal(JSON.stringify(f.capture.manifest).includes(f.root), false)
})

for (const [label, date] of [
	["invalid calendar", "2026-02-30T10:00:00.000Z"],
	["future", "2026-12-03T00:00:00.000Z"],
	["offset", "2026-12-02T10:00:00+08:00"],
])
	test(`rejects ${label} capture time`, () =>
		assert.throws(() => captureIdentity(ID, date, now), /CAPTURE_TIME_INVALID/))
for (const logical of [
	"../escape",
	"/absolute",
	"attachments/../escape",
	"attachments\\escape",
	"attachments/.env",
	"attachments/private.key",
])
	test(`rejects unsafe logical path ${logical}`, () => assert.throws(() => logicalPath(logical)))

test("requires all four explicit logical roles and a nonempty consistency reference", async t => {
	const f = await fixture(t)
	await assert.rejects(
		prepareCapture({ ...f.options, consistencyReference: "" }, { now }),
		/CONSISTENCY_REFERENCE_REQUIRED/
	)
	await writeFile(
		f.plan,
		JSON.stringify({
			version: 1,
			databaseScope: "full-shared-database",
			sources: f.sources.slice(0, 3),
		})
	)
	await assert.rejects(prepareCapture(f.options, { now }), /SOURCE_PLAN_INVALID/)
})

test("rejects an existing target and a target nested inside source inputs", async t => {
	const f = await fixture(t)
	await assert.rejects(
		prepareCapture({ ...f.options, target: f.sources[3].path }, { now }),
		/TARGET_ALREADY_EXISTS/
	)
	await assert.rejects(
		prepareCapture({ ...f.options, target: path.join(f.sources[3].path, "nested") }, { now }),
		/SOURCE_TARGET_OR_SECRET_OVERLAP/
	)
})

for (const kind of ["symlink", "hardlink", "special", "secret"])
	test(`rejects ${kind} source entries before creating capture artifacts`, async t => {
		const f = await fixture(t),
			entry = path.join(f.sources[3].path, kind === "secret" ? ".env" : "unsafe")
		if (kind === "symlink") await symlink(f.sources[0].path, entry)
		if (kind === "hardlink") await link(f.sources[0].path, entry)
		if (kind === "special") assert.equal(spawnSync("mkfifo", [entry]).status, 0)
		if (kind === "secret") await writeFile(entry, "not for capture")
		await assert.rejects(prepareCapture(f.options, { now, env: f.env }))
		await assert.rejects(lstat(f.options.target), { code: "ENOENT" })
	})

test("rejects even unusually named protected credential files inside inputs", async t => {
	const f = await fixture(t)
	f.env.RESTIC_PASSWORD_FILE = path.join(f.sources[3].path, "ordinary-note.txt")
	await writeFile(f.env.RESTIC_PASSWORD_FILE, "never read into capture", { mode: 0o600 })
	await assert.rejects(
		prepareCapture(f.options, { now, env: f.env }),
		/SOURCE_TARGET_OR_SECRET_OVERLAP/
	)
})

test("detects a source changed during streaming before writing any completion manifest", async t => {
	const f = await fixture(t)
	await writeFile(f.sources[0].path, Buffer.alloc(300_000, 65))
	let changed = false
	await assert.rejects(
		prepareCapture(f.options, {
			now,
			onChunk: async ({ source }) => {
				if (!changed) {
					changed = true
					await writeFile(source, "changed")
				}
			},
		}),
		/SOURCE_CHANGED/
	)
	await assert.rejects(lstat(path.join(f.options.target, "manifest.json")), { code: "ENOENT" })
})

test("rechecks earlier source roles after later attachment copying", async t => {
	const f = await fixture(t)
	let changed = false
	await assert.rejects(
		prepareCapture(f.options, {
			now,
			onChunk: async ({ source }) => {
				if (!changed && source.endsWith("attachments.txt")) {
					changed = true
					await writeFile(f.sources[0].path, "changed after database copy")
				}
			},
		}),
		/SOURCE_CHANGED/
	)
})

for (const alteration of ["tampered", "missing", "extra"])
	test(`rejects ${alteration} captured files after resealing`, async t => {
		const f = await prepared(t),
			logical = "attachments/attachments.txt"
		if (alteration === "tampered")
			await sealedEdit(f.capture.capture, logical, async file => {
				const original = await readFile(file)
				await writeFile(file, Buffer.alloc(original.length, 88))
			})
		if (alteration === "missing") await sealedEdit(f.capture.capture, logical, file => unlink(file))
		if (alteration === "extra")
			await sealedEdit(f.capture.capture, "attachments/extra.txt", file =>
				writeFile(file, "extra", { mode: 0o400, flag: "wx" })
			)
		await assert.rejects(validateCapture(f.capture.capture, { now }))
	})

test("rejects case-colliding or traversal entries in a supplied manifest", async t => {
	const f = await prepared(t),
		manifest = structuredClone(f.capture.manifest)
	manifest.files.push(
		{ role: "attachments", path: "attachments/Case.pdf", size: 1, sha256: "a".repeat(64) },
		{ role: "attachments", path: "attachments/case.pdf", size: 1, sha256: "a".repeat(64) }
	)
	assert.throws(
		() => parseManifest(Buffer.from(JSON.stringify(manifest)), { now }),
		/PATH_COLLISION/
	)
	manifest.files.splice(-2)
	manifest.files[0].path = "../outside"
	assert.throws(
		() => parseManifest(Buffer.from(JSON.stringify(manifest)), { now }),
		/UNSAFE_LOGICAL_PATH/
	)
})

test("binds encrypted backup to exact snapshot, manifest, capture tag and sanitized pinned secrets", async t => {
	const f = await prepared(t),
		fake = fakeRestic(f.capture)
	f.env.RESTIC_REPOSITORY = "rest:https://production-never.example"
	f.env.RESTIC_PASSWORD = "ambient-must-not-pass"
	f.env.RESTIC_PASSWORD_COMMAND = "unsafe-command"
	const result = await backupCapture(
		{ capture: f.capture.capture },
		{ env: f.env, runner: fake.runner, now }
	)
	assert.equal(result.snapshotId, SNAPSHOT)
	assert.equal(result.databaseRestoreVerified, false)
	assert.equal(result.manifestSha256, f.capture.manifestSha256)
	for (const call of fake.calls) {
		assert.equal(call.options.env.RESTIC_REPOSITORY, undefined)
		assert.equal(call.options.env.RESTIC_PASSWORD, undefined)
		assert.equal(call.options.env.RESTIC_PASSWORD_COMMAND, undefined)
		assert.notEqual(call.options.env.RESTIC_PASSWORD_FILE, f.passwordFile)
		assert.equal(call.args[0], "--no-cache")
		assert.equal(call.args.includes("unsafe-command"), false)
	}
	await assert.rejects(lstat(fake.calls[0].options.env.RESTIC_PASSWORD_FILE), { code: "ENOENT" })
})

test("rejects every nonzero Restic exit including incomplete-backup status 3 without declaring success", async t => {
	const f = await prepared(t)
	for (const code of [1, 3, 10, null])
		await assert.rejects(
			backupCapture(
				{ capture: f.capture.capture },
				{
					env: f.env,
					now,
					runner: async () => ({
						code,
						stdout: JSON.stringify({ message_type: "summary", snapshot_id: SNAPSHOT }),
					}),
				}
			),
			/RESTIC_OPERATION_FAILED/
		)
})

test("rejects changed capture data during backup rather than acknowledging a possibly partial snapshot", async t => {
	const f = await prepared(t),
		fake = fakeRestic(f.capture, async args => {
			if (args[1] === "backup")
				await sealedEdit(f.capture.capture, "database/prepared.dump", file =>
					writeFile(file, "changed")
				)
		})
	await assert.rejects(
		backupCapture({ capture: f.capture.capture }, { env: f.env, now, runner: fake.runner })
	)
})

test("checks encrypted data, restores only the exact snapshot into a new target and verifies every byte", async t => {
	const f = await prepared(t),
		fake = fakeRestic(f.capture),
		target = path.join(f.root, "verified")
	const result = await recoverFiles(
		{
			action: "verify",
			snapshot: SNAPSHOT,
			captureId: ID,
			manifestSha256: f.capture.manifestSha256,
			target,
		},
		{ env: f.env, now, runner: fake.runner }
	)
	assert.equal(result.status, "files_verified")
	assert.equal(result.databaseRestoreVerified, false)
	assert.deepEqual(
		fake.calls.map(call => call.args[1]),
		["snapshots", "check", "dump", "restore"]
	)
	assert.ok(fake.calls[1].args.includes("--read-data"))
	assert.deepEqual(fake.calls[3].args.slice(-3), ["--verify", "--overwrite", "never"])
	assert.equal((await validateCapture(target, { now })).manifestSha256, f.capture.manifestSha256)
	await assert.rejects(
		recoverFiles(
			{
				action: "restore",
				snapshot: SNAPSHOT,
				captureId: ID,
				manifestSha256: f.capture.manifestSha256,
				target,
			},
			{ env: f.env, now, runner: fake.runner }
		),
		/TARGET_ALREADY_EXISTS/
	)
})

test("refuses latest, wrong capture binding and wrong manifest hash before restoring files", async t => {
	const f = await prepared(t),
		fake = fakeRestic(f.capture)
	for (const extra of [
		{ snapshot: "latest" },
		{ captureId: "e0711328-75f6-4ce3-8cd5-d1462885674b" },
		{ manifestSha256: "b".repeat(64) },
	]) {
		const target = path.join(f.root, "never-restored")
		await assert.rejects(
			recoverFiles(
				{
					action: "restore",
					snapshot: SNAPSHOT,
					captureId: ID,
					manifestSha256: f.capture.manifestSha256,
					target,
					...extra,
				},
				{ env: f.env, now, runner: fake.runner }
			)
		)
		await assert.rejects(lstat(target), { code: "ENOENT" })
	}
})

test("requires protected nonempty password and repository files", async t => {
	const f = await prepared(t),
		fake = fakeRestic(f.capture)
	await chmod(f.passwordFile, 0o644)
	await assert.rejects(
		backupCapture({ capture: f.capture.capture }, { env: f.env, now, runner: fake.runner }),
		/SECRET_FILE_NOT_PRIVATE/
	)
	await chmod(f.passwordFile, 0o600)
	await writeFile(f.passwordFile, "")
	await assert.rejects(
		backupCapture({ capture: f.capture.capture }, { env: f.env, now, runner: fake.runner }),
		/SECRET_FILE_NOT_PRIVATE/
	)
	assert.equal(fake.calls.length, 0)
})

test("CLI errors never expose provider diagnostics, secrets or private filesystem paths", async t => {
	const f = await prepared(t),
		stdout = [],
		stderr = []
	const code = await main(["backup", "--capture", f.capture.capture], {
		env: { ...f.env, RESTIC_PASSWORD_FILE: path.join(f.root, "secret-value-do-not-log") },
		stdout: { write: text => stdout.push(text) },
		stderr: { write: text => stderr.push(text) },
	})
	assert.equal(code, 1)
	assert.equal(stdout.length, 0)
	assert.equal(stderr.join("").includes("secret-value-do-not-log"), false)
	assert.equal(stderr.join("").includes(f.root), false)
})

test("recognizes root source/output overlap without walking the filesystem root", () => {
	assert.equal(within("/private/tmp/new-capture", "/"), true)
	assert.equal(within("/", "/"), true)
	assert.equal(within("/private/tmp/new-capture", "/private/tmp"), true)
	assert.equal(within("/private/tmp-other", "/private/tmp"), false)
})

test("rejects configured credential aliases inside captured files before any Restic call", async t => {
	for (const key of [
		"RESTIC_PASSWORD_FILE",
		"AWS_SHARED_CREDENTIALS_FILE",
		"GOOGLE_APPLICATION_CREDENTIALS",
	]) {
		const f = await prepared(t),
			fake = fakeRestic(f.capture)
		const alias = path.join(f.root, "credential-alias")
		await symlink(path.join(f.capture.capture, "attachments"), alias, "dir")
		f.env[key] = path.join(alias, "attachments.txt")
		await assert.rejects(
			backupCapture({ capture: f.capture.capture }, { env: f.env, now, runner: fake.runner }),
			/CAPTURE_SECRET_OR_REPOSITORY_OVERLAP/
		)
		assert.equal(fake.calls.length, 0)
	}
})

test("rejects overlong or control-bearing saved consistency references", async t => {
	const f = await prepared(t)
	for (const reference of ["x".repeat(501), "operator\nreference"]) {
		const manifest = structuredClone(f.capture.manifest)
		manifest.consistencyAttestation.reference = reference
		assert.throws(
			() => parseManifest(Buffer.from(JSON.stringify(manifest)), { now }),
			/MANIFEST_INVALID/
		)
	}
})

test("CLI accepts the manifest-sha256 flag while rejecting duplicate, unknown and missing actions", async t => {
	const f = await fixture(t)
	for (const [args, expected] of [
		[
			[
				"restore",
				"--snapshot",
				SNAPSHOT,
				"--capture-id",
				ID,
				"--manifest-sha256",
				"b".repeat(64),
				"--target",
				path.join(f.root, "not-created"),
			],
			"RESTIC_BINARY_REQUIRED",
		],
		[["unknown"], "CLI_ARGUMENT_INVALID"],
		[["backup", "--capture", "one", "--capture", "two"], "CLI_ARGUMENT_INVALID"],
	]) {
		const errors = []
		assert.equal(
			await main(args, {
				env: {},
				stdout: { write() {} },
				stderr: { write: value => errors.push(value) },
			}),
			1
		)
		assert.equal(JSON.parse(errors.join("")).code, expected)
	}
})

test("encrypted local Restic recovery restores a synthetic database, audit events and matching documents", async t => {
	if (!RESTIC) {
		t.skip("Set EINVOICE_TEST_RESTIC_BIN explicitly to opt into the isolated local Restic drill")
		return
	}
	assert.equal(path.isAbsolute(RESTIC), true)
	await lstat(RESTIC)
	const f = await fixture(t)
	const documents = [
		{
			invoiceNo: "000001",
			path: "original-pdfs/invoice.pdf",
			fixture: "renderer-01-mixed-vat-items.pdf",
		},
		{
			invoiceNo: "000002",
			path: "repaired-pdfs/invoice.pdf",
			fixture: "renderer-02-vat-exempt-sale.pdf",
		},
	]
	const invoiceRows = []
	const source = new PGlite()
	try {
		await source.exec(`
			CREATE TABLE fixture_invoice (
				invoice_no text PRIMARY KEY,
				document_path text NOT NULL,
				document_sha256 text NOT NULL
			);
			CREATE TABLE fixture_audit (
				invoice_no text REFERENCES fixture_invoice,
				action text NOT NULL
			);
		`)
		for (const document of documents) {
			const pdf = await readFile(
				new URL(
					`../../docs/demo-evidence-2026-11-29/screenshots/${document.fixture}`,
					import.meta.url
				)
			)
			const role = path.dirname(document.path)
			await unlink(path.join(f.root, role, `${role}.txt`))
			await writeFile(path.join(f.root, document.path), pdf, { mode: 0o600 })
			const row = {
				invoice_no: document.invoiceNo,
				document_path: document.path,
				document_sha256: sha256(pdf),
			}
			await source.query("INSERT INTO fixture_invoice VALUES ($1, $2, $3)", Object.values(row))
			await source.query("INSERT INTO fixture_audit VALUES ($1, 'fixture-saved')", [
				document.invoiceNo,
			])
			invoiceRows.push(row)
		}
		const dataDir = await source.dumpDataDir("gzip")
		await writeFile(f.sources[0].path, Buffer.from(await dataDir.arrayBuffer()))
		f.options.capturedAt = new Date().toISOString()
	} finally {
		await source.close()
	}
	const capture = await prepareCapture(f.options, { env: f.env })
	const env = { ...f.env, EINVOICE_RESTIC_BIN: RESTIC }
	assert.equal(path.isAbsolute(f.repository), true)
	assert.equal(f.repository.startsWith(`${f.root}${path.sep}`), true)
	const initialized = await spawnRestic(RESTIC, ["--no-cache", "init", "--json"], { env })
	assert.equal(initialized.code, 0)
	const script = fileURLToPath(new URL("../einvoice-backup.mjs", import.meta.url))
	const backedUp = await spawnRestic(
		process.execPath,
		[script, "backup", "--capture", capture.capture],
		{ env }
	)
	assert.equal(backedUp.code, 0)
	const backup = JSON.parse(backedUp.stdout.toString("utf8"))
	assert.match(backup.snapshotId, /^[a-f0-9]{64}$/)
	const target = path.join(f.root, "actual-restored")
	const recoveryDecisionAt = new Date()
	const recoveryStarted = performance.now()
	const recovered = await spawnRestic(
		process.execPath,
		[
			script,
			"verify",
			"--snapshot",
			backup.snapshotId,
			"--capture-id",
			ID,
			"--manifest-sha256",
			backup.manifestSha256,
			"--target",
			target,
		],
		{ env }
	)
	assert.equal(recovered.code, 0)
	const verified = JSON.parse(recovered.stdout.toString("utf8"))
	assert.equal(verified.status, "files_verified")
	assert.equal(verified.databaseRestoreVerified, false)
	const restoredDump = await readFile(path.join(target, "database/prepared.dump"))
	const database = new PGlite({ loadDataDir: new Blob([restoredDump]) })
	try {
		const invoices = await database.query("SELECT * FROM fixture_invoice ORDER BY invoice_no")
		assert.deepEqual(invoices.rows, invoiceRows)
		const audit = await database.query("SELECT * FROM fixture_audit ORDER BY invoice_no")
		assert.deepEqual(
			audit.rows,
			invoiceRows.map(({ invoice_no }) => ({ invoice_no, action: "fixture-saved" }))
		)
		for (const row of invoices.rows) {
			const pdf = await readFile(path.join(target, row.document_path))
			assert.equal(sha256(pdf), row.document_sha256)
		}
		assert.equal(
			await readFile(path.join(target, "attachments/attachments.txt"), "utf8"),
			"synthetic attachments"
		)
	} finally {
		await database.close()
	}
	t.diagnostic(
		JSON.stringify({
			drill: "isolated-synthetic-postgresql-and-document-recovery",
			snapshotId: backup.snapshotId,
			manifestSha256: backup.manifestSha256,
			fileCount: backup.fileCount,
			totalBytes: backup.totalBytes,
			invoiceRowsVerified: invoiceRows.length,
			auditRowsVerified: invoiceRows.length,
			pdfHashesVerified: documents.length,
			attachmentsVerified: 1,
			captureAgeAtRecoveryMilliseconds: recoveryDecisionAt - Date.parse(f.options.capturedAt),
			fixtureRecoveryMilliseconds: Math.ceil(performance.now() - recoveryStarted),
			databaseRestoreVerified: true,
			productionRecoveryVerified: false,
		})
	)
})
