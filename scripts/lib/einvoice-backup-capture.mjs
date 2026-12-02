import { createHash } from "node:crypto"
import { constants } from "node:fs"
import { chmod, lstat, mkdir, open, readdir, readFile, realpath, writeFile } from "node:fs/promises"
import path from "node:path"

export const ROLES = ["database", "original-pdfs", "repaired-pdfs", "attachments"]
export const MANIFEST = "manifest.json"
const UUID = /^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/i
const HASH = /^[a-f0-9]{64}$/
const exactKeys = (value, keys) =>
	value &&
	typeof value === "object" &&
	!Array.isArray(value) &&
	Object.keys(value).length === keys.length &&
	keys.every(key => Object.hasOwn(value, key))
export class BackupError extends Error {
	constructor(code) {
		super(code)
		this.name = "BackupError"
		this.code = code
	}
}
export const fail = code => {
	throw new BackupError(code)
}
export const sha256 = bytes => createHash("sha256").update(bytes).digest("hex")
export function normalizeCaptureId(value) {
	if (typeof value !== "string" || !UUID.test(value)) fail("CAPTURE_ID_INVALID")
	return value.toLowerCase()
}
export const within = (candidate, root) => {
	const relative = path.relative(path.resolve(root), path.resolve(candidate))
	return (
		relative === "" ||
		(relative !== ".." && !relative.startsWith(`..${path.sep}`) && !path.isAbsolute(relative))
	)
}
const fingerprint = stat =>
	[stat.dev, stat.ino, stat.size, stat.mtimeNs, stat.ctimeNs, stat.mode, stat.nlink]
		.map(String)
		.join(":")
const secretName = name =>
	/^(?:\.env(?:\..*)?|\.git|\.codex|\.aws|\.ssh|\.npmrc|\.pypirc|credentials(?:\..*)?|id_rsa|id_ed25519|restic[-_.]?(?:password|repository)(?:\..*)?|password(?:\..*)?)$/i.test(
		name
	) || /\.(?:pem|key|p12|pfx|kdbx)$/i.test(name)
function safeSegment(value) {
	if (
		!value ||
		value === "." ||
		value === ".." ||
		/[\\/:\x00-\x1f\x7f]/.test(value) ||
		/[. ]$/.test(value) ||
		/^(?:con|prn|aux|nul|com[1-9]|lpt[1-9])(?:\.|$)/i.test(value)
	)
		fail("UNSAFE_LOGICAL_PATH")
	if (secretName(value)) fail("SECRET_SOURCE_REJECTED")
}
export function logicalPath(value) {
	if (typeof value !== "string" || value.startsWith("/") || value.includes("\\"))
		fail("UNSAFE_LOGICAL_PATH")
	for (const segment of value.split("/")) safeSegment(segment)
	return value
}
export function captureIdentity(captureId, capturedAt, now = new Date()) {
	const normalizedId = normalizeCaptureId(captureId)
	if (
		typeof capturedAt !== "string" ||
		!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/.test(capturedAt)
	)
		fail("CAPTURE_TIME_INVALID")
	const time = new Date(capturedAt)
	if (!Number.isFinite(time.getTime()) || time.toISOString() !== capturedAt || time > now)
		fail("CAPTURE_TIME_INVALID")
	return { captureId: normalizedId, capturedAt }
}
async function absent(target) {
	try {
		await lstat(target)
		fail("TARGET_ALREADY_EXISTS")
	} catch (error) {
		if (error?.code !== "ENOENT") throw error
	}
}
export async function newTargetPath(target) {
	if (typeof target !== "string" || !path.isAbsolute(target)) fail("TARGET_MUST_BE_ABSOLUTE")
	const canonical = path.join(await realpath(path.dirname(target)), path.basename(target))
	await absent(canonical)
	return canonical
}
export async function createPrivateTarget(target) {
	await mkdir(target, { mode: 0o700 })
	const stat = await lstat(target)
	if (!stat.isDirectory() || stat.isSymbolicLink() || (stat.mode & 0o077) !== 0)
		fail("TARGET_NOT_PRIVATE")
}
export async function sealCapture(target) {
	const entries = await scanTree(target, { allowManifest: true })
	for (const entry of [...entries].reverse())
		await chmod(entry.full, entry.directory ? 0o500 : 0o400)
}
function addCollision(seen, logical) {
	const key = logical.normalize("NFC").toLowerCase()
	if (seen.has(key)) fail("PATH_COLLISION")
	seen.add(key)
}
export async function scanTree(root, { role, forbidden = [], allowManifest = false } = {}) {
	const entries = [],
		seen = new Set()
	async function visit(full, relative) {
		const stat = await lstat(full, { bigint: true })
		if (stat.isSymbolicLink()) fail("SYMLINK_REJECTED")
		if (forbidden.some(secret => within(full, secret) || (within(secret, full) && stat.isFile())))
			fail("SECRET_SOURCE_REJECTED")
		const logical = relative ? relative.split(path.sep).join("/") : ""
		if (relative) {
			if (!(allowManifest && logical === MANIFEST)) logicalPath(logical)
			addCollision(seen, logical)
		}
		if (stat.isDirectory()) {
			entries.push({ full, logical, directory: true, fingerprint: fingerprint(stat), role })
			for (const name of (await readdir(full)).sort()) {
				safeSegment(name)
				await visit(path.join(full, name), path.join(relative, name))
			}
		} else if (stat.isFile()) {
			if (stat.nlink !== 1n) fail("HARDLINK_REJECTED")
			if (stat.size > BigInt(Number.MAX_SAFE_INTEGER)) fail("FILE_TOO_LARGE")
			entries.push({
				full,
				logical,
				directory: false,
				size: Number(stat.size),
				fingerprint: fingerprint(stat),
				role,
			})
		} else fail("SPECIAL_FILE_REJECTED")
	}
	await visit(root, "")
	return entries
}
async function readStable(source, destination, expected, onChunk) {
	const input = await open(source, constants.O_RDONLY | constants.O_NOFOLLOW)
	let output
	try {
		const before = await input.stat({ bigint: true })
		if (!before.isFile() || before.nlink !== 1n || fingerprint(before) !== expected)
			fail("SOURCE_CHANGED")
		if (destination)
			output = await open(
				destination,
				constants.O_WRONLY | constants.O_CREAT | constants.O_EXCL | constants.O_NOFOLLOW,
				0o600
			)
		const digest = createHash("sha256"),
			buffer = Buffer.alloc(128 * 1024)
		let size = 0
		while (true) {
			const { bytesRead } = await input.read(buffer, 0, buffer.length, null)
			if (!bytesRead) break
			const chunk = buffer.subarray(0, bytesRead)
			digest.update(chunk)
			if (output) {
				let offset = 0
				while (offset < bytesRead)
					offset += (await output.write(chunk, offset, bytesRead - offset)).bytesWritten
			}
			size += bytesRead
			await onChunk?.({ source, size })
		}
		if (
			fingerprint(await input.stat({ bigint: true })) !== expected ||
			fingerprint(await lstat(source, { bigint: true })) !== expected ||
			BigInt(size) !== before.size
		)
			fail("SOURCE_CHANGED")
		await output?.sync()
		return { size, sha256: digest.digest("hex") }
	} finally {
		await input.close()
		await output?.close()
	}
}
export async function readPrivateSecret(file) {
	if (typeof file !== "string" || !path.isAbsolute(file)) fail("SECRET_FILE_REQUIRED")
	const stat = await lstat(file, { bigint: true })
	if (
		!stat.isFile() ||
		stat.isSymbolicLink() ||
		stat.nlink !== 1n ||
		(stat.mode & 0o177n) !== 0n ||
		stat.size <= 0n ||
		stat.size > 1_048_576n ||
		(process.getuid && stat.uid !== BigInt(process.getuid()))
	)
		fail("SECRET_FILE_NOT_PRIVATE")
	const handle = await open(file, constants.O_RDONLY | constants.O_NOFOLLOW)
	try {
		if (fingerprint(await handle.stat({ bigint: true })) !== fingerprint(stat))
			fail("SECRET_FILE_CHANGED")
		const bytes = await handle.readFile()
		if (
			!bytes.toString("utf8").trim() ||
			fingerprint(await handle.stat({ bigint: true })) !== fingerprint(stat) ||
			fingerprint(await lstat(file, { bigint: true })) !== fingerprint(stat)
		)
			fail("SECRET_FILE_CHANGED")
		return bytes
	} finally {
		await handle.close()
	}
}
async function secretPaths(env) {
	const values = [
		env.RESTIC_PASSWORD_FILE,
		env.RESTIC_REPOSITORY_FILE,
		env.AWS_SHARED_CREDENTIALS_FILE,
		env.AWS_CONFIG_FILE,
		env.GOOGLE_APPLICATION_CREDENTIALS,
	].filter(value => typeof value === "string" && value.length)
	if (values.some(value => !path.isAbsolute(value))) fail("SECRET_FILE_REQUIRED")
	return Promise.all(
		values.map(async value => {
			try {
				return await realpath(value)
			} catch {
				return path.resolve(value)
			}
		})
	)
}
export async function prepareCapture(options, { env = {}, now = new Date(), onChunk } = {}) {
	const identity = captureIdentity(options.captureId, options.capturedAt, now)
	const reference = options.consistencyReference?.trim()
	if (!reference || reference.length > 500 || /[\x00-\x1f\x7f]/.test(reference))
		fail("CONSISTENCY_REFERENCE_REQUIRED")
	const plan = JSON.parse(await readFile(options.sources, "utf8"))
	if (
		!exactKeys(plan, ["version", "databaseScope", "sources"]) ||
		plan.version !== 1 ||
		plan.databaseScope !== "full-shared-database" ||
		!Array.isArray(plan.sources) ||
		plan.sources.length !== ROLES.length
	)
		fail("SOURCE_PLAN_INVALID")
	const target = await newTargetPath(options.target),
		forbidden = await secretPaths(env),
		sources = [],
		roles = new Set()
	for (const item of plan.sources) {
		if (
			!exactKeys(item, ["role", "path"]) ||
			!ROLES.includes(item.role) ||
			roles.has(item.role) ||
			typeof item.path !== "string" ||
			!path.isAbsolute(item.path)
		)
			fail("SOURCE_PLAN_INVALID")
		roles.add(item.role)
		const stat = await lstat(item.path)
		if (stat.isSymbolicLink()) fail("SYMLINK_REJECTED")
		const root = await realpath(item.path)
		for (const segment of root.split(path.sep).filter(Boolean)) safeSegment(segment)
		if (
			within(target, root) ||
			within(root, target) ||
			forbidden.some(secret => within(secret, root) || within(root, secret))
		)
			fail("SOURCE_TARGET_OR_SECRET_OVERLAP")
		if (
			(item.role === "database" && (!stat.isFile() || !stat.size)) ||
			(item.role !== "database" && !stat.isDirectory())
		)
			fail("SOURCE_ROLE_INVALID")
		if (sources.some(source => within(root, source.root) || within(source.root, root)))
			fail("SOURCE_OVERLAP")
		sources.push({
			role: item.role,
			root,
			entries: await scanTree(root, { role: item.role, forbidden }),
		})
	}
	await createPrivateTarget(target)
	const files = [],
		directories = new Set(ROLES),
		collisions = new Set()
	for (const source of sources) {
		await mkdir(path.join(target, source.role), { mode: 0o700 })
		for (const entry of source.entries) {
			const logical =
				source.role === "database"
					? "database/prepared.dump"
					: entry.logical
						? `${source.role}/${entry.logical}`
						: source.role
			if (entry.directory && !entry.logical) continue
			logicalPath(logical)
			addCollision(collisions, logical)
			const destination = path.join(target, ...logical.split("/"))
			if (entry.directory) {
				await mkdir(destination, { mode: 0o700 })
				directories.add(logical)
			} else
				files.push({
					role: source.role,
					path: logical,
					...(await readStable(entry.full, destination, entry.fingerprint, onChunk)),
				})
		}
		const after = await scanTree(source.root, { role: source.role, forbidden })
		if (
			JSON.stringify(after.map(({ full, fingerprint }) => [full, fingerprint])) !==
			JSON.stringify(source.entries.map(({ full, fingerprint }) => [full, fingerprint]))
		)
			fail("SOURCE_CHANGED")
	}
	for (const source of sources) {
		const after = await scanTree(source.root, { role: source.role, forbidden })
		if (
			JSON.stringify(after.map(({ full, fingerprint }) => [full, fingerprint])) !==
			JSON.stringify(source.entries.map(({ full, fingerprint }) => [full, fingerprint]))
		)
			fail("SOURCE_CHANGED")
	}
	const manifest = {
		version: 1,
		databaseScope: "full-shared-database",
		...identity,
		consistencyAttestation: { status: "unverified", reference },
		directories: [...directories].sort(),
		files: files.sort((a, b) => a.path.localeCompare(b.path, "en")),
	}
	await writeFile(path.join(target, MANIFEST), `${JSON.stringify(manifest, null, 2)}\n`, {
		mode: 0o600,
		flag: "wx",
	})
	await sealCapture(target)
	return validateCapture(target, { now })
}
export function parseManifest(bytes, { now = new Date(), captureId, manifestSha256 } = {}) {
	if (manifestSha256 && sha256(bytes) !== manifestSha256) fail("MANIFEST_HASH_MISMATCH")
	const manifest = JSON.parse(bytes.toString("utf8"))
	if (
		!exactKeys(manifest, [
			"version",
			"databaseScope",
			"captureId",
			"capturedAt",
			"consistencyAttestation",
			"directories",
			"files",
		])
	)
		fail("MANIFEST_INVALID")
	const identity = captureIdentity(manifest.captureId, manifest.capturedAt, now)
	if (captureId && identity.captureId !== captureId.toLowerCase()) fail("CAPTURE_BINDING_MISMATCH")
	if (
		manifest.version !== 1 ||
		manifest.databaseScope !== "full-shared-database" ||
		!exactKeys(manifest.consistencyAttestation, ["status", "reference"]) ||
		manifest.consistencyAttestation.status !== "unverified" ||
		typeof manifest.consistencyAttestation.reference !== "string" ||
		!manifest.consistencyAttestation.reference.trim() ||
		manifest.consistencyAttestation.reference.length > 500 ||
		/[\x00-\x1f\x7f]/.test(manifest.consistencyAttestation.reference) ||
		!Array.isArray(manifest.files) ||
		!Array.isArray(manifest.directories)
	)
		fail("MANIFEST_INVALID")
	const seen = new Set([MANIFEST]),
		filePaths = new Set()
	for (const directory of manifest.directories) {
		logicalPath(directory)
		if (!ROLES.includes(directory.split("/")[0])) fail("MANIFEST_INVALID")
		addCollision(seen, directory)
	}
	for (const role of ROLES) if (!manifest.directories.includes(role)) fail("MANIFEST_INVALID")
	let databases = 0,
		totalBytes = 0
	for (const file of manifest.files) {
		if (!exactKeys(file, ["role", "path", "size", "sha256"])) fail("MANIFEST_INVALID")
		logicalPath(file.path)
		if (
			!ROLES.includes(file.role) ||
			!file.path.startsWith(`${file.role}/`) ||
			!Number.isSafeInteger(file.size) ||
			file.size < 0 ||
			!HASH.test(file.sha256 ?? "")
		)
			fail("MANIFEST_INVALID")
		if (file.role === "database") {
			if (file.path !== "database/prepared.dump" || file.size === 0) fail("MANIFEST_INVALID")
			databases++
		}
		addCollision(seen, file.path)
		filePaths.add(file.path)
		totalBytes += file.size
		if (!Number.isSafeInteger(totalBytes)) fail("CAPTURE_TOO_LARGE")
	}
	if (databases !== 1) fail("MANIFEST_INVALID")
	for (const logical of [...manifest.directories, ...filePaths]) {
		const parent = path.posix.dirname(logical)
		if (parent !== "." && !manifest.directories.includes(parent)) fail("MANIFEST_INVALID")
	}
	return { manifest, manifestSha256: sha256(bytes), fileCount: manifest.files.length, totalBytes }
}
export async function validateCapture(capture, options = {}) {
	const rootStat = await lstat(capture)
	if (!rootStat.isDirectory() || rootStat.isSymbolicLink() || (rootStat.mode & 0o077) !== 0)
		fail("CAPTURE_NOT_PRIVATE")
	const entries = await scanTree(capture, { allowManifest: true })
	const manifestEntry = entries.find(entry => entry.logical === MANIFEST)
	if (!manifestEntry || manifestEntry.directory) fail("MANIFEST_MISSING")
	const bytes = await readFile(path.join(capture, MANIFEST))
	if (
		fingerprint(await lstat(path.join(capture, MANIFEST), { bigint: true })) !==
		manifestEntry.fingerprint
	)
		fail("SOURCE_CHANGED")
	const result = parseManifest(bytes, options),
		expected = new Map(result.manifest.files.map(file => [file.path, file]))
	const actualFiles = entries.filter(entry => !entry.directory && entry.logical !== MANIFEST)
	const actualDirectories = entries
		.filter(entry => entry.directory && entry.logical)
		.map(entry => entry.logical)
		.sort()
	if (
		actualFiles.length !== expected.size ||
		JSON.stringify(actualDirectories) !== JSON.stringify([...result.manifest.directories].sort())
	)
		fail("CAPTURE_COMPLETENESS_FAILED")
	for (const entry of entries) {
		const mode = (await lstat(entry.full)).mode
		if (mode & 0o077) fail("CAPTURE_NOT_PRIVATE")
		if (options.requireSealed !== false && mode & 0o222) fail("CAPTURE_NOT_SEALED")
	}
	for (const entry of actualFiles) {
		const wanted = expected.get(entry.logical)
		if (!wanted || wanted.size !== entry.size) fail("CAPTURE_COMPLETENESS_FAILED")
		const actual = await readStable(entry.full, null, entry.fingerprint)
		if (actual.sha256 !== wanted.sha256) fail("CAPTURE_HASH_MISMATCH")
	}
	return {
		...result,
		capture: await realpath(capture),
		captureId: result.manifest.captureId,
		capturedAt: result.manifest.capturedAt,
	}
}
