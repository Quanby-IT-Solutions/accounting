#!/usr/bin/env node
import { spawn } from "node:child_process"
import { chmod, lstat, mkdtemp, realpath, rmdir, unlink, writeFile } from "node:fs/promises"
import os from "node:os"
import path from "node:path"
import { pathToFileURL } from "node:url"

import {
	BackupError,
	createPrivateTarget,
	fail,
	newTargetPath,
	normalizeCaptureId,
	parseManifest,
	prepareCapture,
	readPrivateSecret,
	scanTree,
	sealCapture,
	validateCapture,
	within,
} from "./lib/einvoice-backup-capture.mjs"

export { prepareCapture, validateCapture, BackupError }
const HOST = "quanby-e-invoicing"
const SNAPSHOT = /^[a-f0-9]{64}$/
const MAX_OUTPUT = 64 * 1024 * 1024
const summary = capture => ({
	captureId: capture.captureId,
	capturedAt: capture.capturedAt,
	manifestSha256: capture.manifestSha256,
	fileCount: capture.fileCount,
	totalBytes: capture.totalBytes,
	consistencyAttestation: "unverified",
	databaseRestoreVerified: false,
})

/** Never invoke a shell, inherit plain Restic credentials, or expose child stderr. */
export function spawnRestic(binary, args, { cwd, env, maxBytes = MAX_OUTPUT } = {}) {
	return new Promise((resolve, reject) => {
		const chunks = []
		let size = 0,
			failed = false
		const child = spawn(binary, args, {
			cwd,
			env,
			shell: false,
			stdio: ["ignore", "pipe", "ignore"],
		})
		child.stdout.on("data", chunk => {
			size += chunk.length
			if (size > maxBytes) {
				failed = true
				child.kill()
				reject(new BackupError("RESTIC_OUTPUT_LIMIT"))
				return
			}
			chunks.push(chunk)
		})
		child.once("error", () => {
			failed = true
			reject(new BackupError("RESTIC_START_FAILED"))
		})
		child.once("close", code => {
			if (!failed) resolve({ code, stdout: Buffer.concat(chunks) })
		})
	})
}
async function configuration(env, localRepositoryRoot) {
	if (!env || !path.isAbsolute(env.EINVOICE_RESTIC_BIN ?? "")) fail("RESTIC_BINARY_REQUIRED")
	const binary = await realpath(env.EINVOICE_RESTIC_BIN),
		stat = await lstat(binary)
	if (!stat.isFile() || !(stat.mode & 0o111) || stat.mode & 0o022) fail("RESTIC_BINARY_INVALID")
	const repository = await readPrivateSecret(env.RESTIC_REPOSITORY_FILE)
	const password = await readPrivateSecret(env.RESTIC_PASSWORD_FILE)
	const address = repository.toString("utf8").trim()
	if (!address || /[\x00-\x1f\x7f]/.test(address)) fail("REPOSITORY_FILE_INVALID")
	const localAddress = address.startsWith("local:") ? address.slice(6) : address
	if (
		!path.isAbsolute(localAddress) &&
		!/^(?:s3|sftp|rest|azure|gs|b2|rclone|swift):/.test(address)
	)
		fail("REPOSITORY_FILE_INVALID")
	const localRepository = path.isAbsolute(localAddress) ? await realpath(localAddress) : null
	const providerFiles = {}
	for (const key of [
		"AWS_SHARED_CREDENTIALS_FILE",
		"AWS_CONFIG_FILE",
		"GOOGLE_APPLICATION_CREDENTIALS",
	]) {
		if (!env[key]) continue
		if (!path.isAbsolute(env[key])) fail("PROVIDER_CREDENTIAL_PATH_INVALID")
		providerFiles[key] = await realpath(env[key])
	}
	if (
		localRepositoryRoot &&
		(!localRepository || !within(localRepository, await realpath(localRepositoryRoot)))
	)
		fail("TEST_REPOSITORY_MUST_BE_LOCAL")
	return {
		binary,
		repository,
		password,
		localRepository,
		providerFiles,
		secretPaths: [
			await realpath(env.RESTIC_PASSWORD_FILE),
			await realpath(env.RESTIC_REPOSITORY_FILE),
			...Object.values(providerFiles),
		],
	}
}
async function withRestic(env, dependencies, operation) {
	const config = await configuration(env, dependencies.localRepositoryRoot)
	const pin = await mkdtemp(path.join(await realpath(os.tmpdir()), "einvoice-restic-"))
	await chmod(pin, 0o700)
	const repositoryFile = path.join(pin, "repository"),
		passwordFile = path.join(pin, "password")
	try {
		await writeFile(repositoryFile, config.repository, { mode: 0o400, flag: "wx" })
		await writeFile(passwordFile, config.password, { mode: 0o400, flag: "wx" })
		const childEnv = Object.fromEntries(
			Object.entries(env).filter(
				([key]) =>
					!key.startsWith("RESTIC_") &&
					!["NODE_OPTIONS", "BASH_ENV", "ENV"].includes(key) &&
					!key.startsWith("DYLD_") &&
					!key.startsWith("LD_")
			)
		)
		childEnv.RESTIC_REPOSITORY_FILE = repositoryFile
		childEnv.RESTIC_PASSWORD_FILE = passwordFile
		Object.assign(childEnv, config.providerFiles)
		const runner =
			dependencies.runner ?? ((args, options) => spawnRestic(config.binary, args, options))
		const call = async (args, options = {}) => {
			let result
			try {
				result = await runner(["--no-cache", ...args], { ...options, env: childEnv })
			} catch {
				fail("RESTIC_OPERATION_FAILED")
			}
			if (result?.code !== 0) fail("RESTIC_OPERATION_FAILED")
			const bytes = Buffer.from(result.stdout ?? "")
			if (bytes.length > MAX_OUTPUT) fail("RESTIC_OUTPUT_LIMIT")
			return bytes
		}
		return await operation(call, config)
	} finally {
		config.repository.fill(0)
		config.password.fill(0)
		for (const file of [repositoryFile, passwordFile]) {
			try {
				await unlink(file)
			} catch {}
		}
		try {
			await rmdir(pin)
		} catch {} // Never recursively remove an unknown path or unexpected entry.
	}
}
function json(bytes) {
	try {
		return JSON.parse(bytes.toString("utf8"))
	} catch {
		fail("RESTIC_RESPONSE_INVALID")
	}
}
async function snapshotBinding(call, snapshotId, captureId, expectedPath) {
	if (!SNAPSHOT.test(snapshotId ?? "")) fail("EXACT_SNAPSHOT_ID_REQUIRED")
	const snapshots = json(await call(["snapshots", "--json", snapshotId]))
	if (
		!Array.isArray(snapshots) ||
		snapshots.length !== 1 ||
		!snapshots[0] ||
		typeof snapshots[0] !== "object" ||
		snapshots[0].id !== snapshotId ||
		snapshots[0].hostname !== HOST ||
		!Array.isArray(snapshots[0].tags) ||
		!snapshots[0].tags.every(tag => typeof tag === "string") ||
		!snapshots[0].tags.includes(`capture:${captureId}`) ||
		!Array.isArray(snapshots[0].paths) ||
		snapshots[0].paths.length !== 1 ||
		typeof snapshots[0].paths[0] !== "string" ||
		!(path.isAbsolute(snapshots[0].paths[0]) || path.win32.isAbsolute(snapshots[0].paths[0])) ||
		(expectedPath && snapshots[0].paths[0] !== expectedPath)
	)
		fail("SNAPSHOT_BINDING_MISMATCH")
	return snapshots[0]
}
function outsideSecrets(target, config) {
	const inputs = [...config.secretPaths, config.localRepository]
		.filter(Boolean)
		.map(value => path.resolve(value))
	if (inputs.some(input => within(input, target) || within(target, input)))
		fail("CAPTURE_SECRET_OR_REPOSITORY_OVERLAP")
}
export async function backupCapture(options, dependencies = {}) {
	const { env, now = new Date() } = dependencies
	const capture = await validateCapture(options.capture, { now })
	return withRestic(env, dependencies, async (call, config) => {
		outsideSecrets(capture.capture, config)
		const before = await scanTree(capture.capture, { allowManifest: true })
		const output = await call(
			[
				"backup",
				"--json",
				"--no-scan",
				"--host",
				HOST,
				"--tag",
				`capture:${capture.captureId}`,
				".",
			],
			{ cwd: capture.capture }
		)
		let lines
		try {
			lines = output
				.toString("utf8")
				.trim()
				.split("\n")
				.filter(Boolean)
				.map(line => JSON.parse(line))
		} catch {
			fail("RESTIC_RESPONSE_INVALID")
		}
		const completed = lines.filter(line => line.message_type === "summary")
		if (completed.length !== 1 || !SNAPSHOT.test(completed[0].snapshot_id ?? ""))
			fail("RESTIC_BACKUP_INCOMPLETE")
		const snapshotId = completed[0].snapshot_id
		await snapshotBinding(call, snapshotId, capture.captureId, capture.capture)
		const savedManifest = await call(["dump", snapshotId, "/manifest.json"])
		parseManifest(savedManifest, {
			now,
			captureId: capture.captureId,
			manifestSha256: capture.manifestSha256,
		})
		const after = await validateCapture(capture.capture, {
			now,
			manifestSha256: capture.manifestSha256,
		})
		const current = await scanTree(capture.capture, { allowManifest: true })
		if (
			JSON.stringify(before.map(({ full, fingerprint }) => [full, fingerprint])) !==
			JSON.stringify(current.map(({ full, fingerprint }) => [full, fingerprint]))
		)
			fail("CAPTURE_CHANGED_DURING_BACKUP")
		return { action: "backup", status: "encrypted_snapshot_created", snapshotId, ...summary(after) }
	})
}
/** Both operations are file-only recovery drills. Neither invokes or verifies a database restore. */
export async function recoverFiles(options, dependencies = {}) {
	if (!["verify", "restore"].includes(options.action)) fail("ACTION_INVALID")
	if (!SNAPSHOT.test(options.snapshot ?? "") || !SNAPSHOT.test(options.manifestSha256 ?? ""))
		fail("EXACT_SNAPSHOT_BINDING_REQUIRED")
	const captureId = normalizeCaptureId(options.captureId)
	const target = await newTargetPath(options.target),
		{ env, now = new Date() } = dependencies
	return withRestic(env, dependencies, async (call, config) => {
		outsideSecrets(target, config)
		await snapshotBinding(call, options.snapshot, captureId)
		await call(["check", "--read-data"])
		const manifestBytes = await call(["dump", options.snapshot, "/manifest.json"])
		const declared = parseManifest(manifestBytes, {
			now,
			captureId: options.captureId,
			manifestSha256: options.manifestSha256,
		})
		await createPrivateTarget(target)
		await call([
			"restore",
			options.snapshot,
			"--target",
			target,
			"--verify",
			"--overwrite",
			"never",
		])
		const capture = await validateCapture(target, {
			now,
			captureId: declared.manifest.captureId,
			manifestSha256: options.manifestSha256,
			requireSealed: false,
		})
		await sealCapture(target)
		return {
			action: options.action,
			status: "files_verified",
			snapshotId: options.snapshot,
			...summary(capture),
			databaseRestoreVerified: false,
		}
	})
}
function argumentsFor(argv) {
	const [action, ...args] = argv,
		values = {}
	for (let index = 0; index < args.length; index += 2) {
		const key = args[index],
			value = args[index + 1]
		if (
			!/^--[a-z][a-z0-9-]*$/.test(key ?? "") ||
			value === undefined ||
			value.startsWith("--") ||
			key in values
		)
			fail("CLI_ARGUMENT_INVALID")
		values[key] = value
	}
	const schemas = {
		prepare: ["--sources", "--target", "--capture-id", "--captured-at", "--consistency-reference"],
		backup: ["--capture"],
		verify: ["--snapshot", "--capture-id", "--manifest-sha256", "--target"],
		restore: ["--snapshot", "--capture-id", "--manifest-sha256", "--target"],
	}
	const allowed = schemas[action]
	if (
		!allowed ||
		allowed.some(key => !values[key]) ||
		Object.keys(values).some(key => !allowed.includes(key))
	)
		fail("CLI_ARGUMENT_INVALID")
	return { action, values }
}
export async function main(
	argv,
	{ env = process.env, stdout = process.stdout, stderr = process.stderr } = {}
) {
	try {
		const { action, values } = argumentsFor(argv)
		let result
		if (action === "prepare")
			result = {
				action,
				status: "prepared_files_only",
				...summary(
					await prepareCapture(
						{
							sources: values["--sources"],
							target: values["--target"],
							captureId: values["--capture-id"],
							capturedAt: values["--captured-at"],
							consistencyReference: values["--consistency-reference"],
						},
						{ env }
					)
				),
			}
		else if (action === "backup")
			result = await backupCapture({ capture: values["--capture"] }, { env })
		else
			result = await recoverFiles(
				{
					action,
					target: values["--target"],
					snapshot: values["--snapshot"],
					captureId: values["--capture-id"],
					manifestSha256: values["--manifest-sha256"],
				},
				{ env }
			)
		stdout.write(`${JSON.stringify(result)}\n`)
		return 0
	} catch (error) {
		stderr.write(
			`${JSON.stringify({ status: "failed", code: error instanceof BackupError ? error.code : "BACKUP_OPERATION_FAILED", databaseRestoreVerified: false })}\n`
		)
		return 1
	}
}
if (process.argv[1] && pathToFileURL(path.resolve(process.argv[1])).href === import.meta.url)
	process.exitCode = await main(process.argv.slice(2))
