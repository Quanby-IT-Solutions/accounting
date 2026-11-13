import { createHash, randomUUID } from "node:crypto"
import { constants } from "node:fs"
import { lstat, mkdir, open, opendir, rename, unlink, type FileHandle } from "node:fs/promises"
import path from "node:path"

import { assertLocalStorageKey } from "../s3/local-storage"
import { assertMirrorReference } from "../s3/mirror-provider"
import {
	MAX_GENERATED_INVOICE_PDF_BYTES,
	MAX_UPLOAD_BYTES,
	maxStoredFileBytes,
	validateUpload,
} from "../upload/upload-policy"
import { checkReadableStorageReady } from "./local-provider-config"
import { ReadableLocalProvider, type ReadableLocalObject } from "./readable-local-provider"

const MAGIC = Buffer.from("QAFILE1\n")
const PREFIX_BYTES = MAGIC.length + 4
const MAX_HEADER_BYTES = 65_536
const OBJECT_NAME = /^[a-f0-9]{64}\.qafile$/
const GENERATION = /^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/i
const DIRECTORY_FLAGS = constants.O_RDONLY | constants.O_DIRECTORY | constants.O_NOFOLLOW
const FILE_FLAGS = constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK
const MARKER = "migration-complete.json"
const STATE = "migration-state.json"

export class ReadableMigrationError extends Error {
	constructor(readonly code: string) {
		super(code)
	}
}

type Options = {
	mode: "preview" | "execute" | "verify" | "ready"
	sourceRoot?: string
	destinationRoot: string
	groupId: number
}
type Issue = { code: string; pathHash: string }
type SourceFile = {
	relativePath: string
	envelopeSize: number
	envelopeSha256: string
	record: ReadableLocalObject
}
type Inventory = { files: SourceFile[]; issues: Issue[]; sourceFingerprint: string }
type Marker = {
	version: 1
	format: "readable-v1"
	completedAt: string
	fileCount: number
	sourceFingerprint: string
}

const sha256 = (bytes: string | Buffer) => createHash("sha256").update(bytes).digest("hex")
function failure(code: string): never {
	throw new ReadableMigrationError(code)
}
const missing = (error: unknown) => (error as NodeJS.ErrnoException)?.code === "ENOENT"

export function parseReadableMigrationArguments(
	args: string[],
	environment = process.env
): Options {
	const values = new Map<string, string>()
	let mode: Options["mode"] = "preview"
	for (let index = 0; index < args.length; index++) {
		const argument = args[index]!
		if (["--execute", "--verify-only", "--check-ready"].includes(argument)) {
			if (mode !== "preview") failure("MIGRATION_AMBIGUOUS_MODE")
			mode =
				argument === "--execute" ? "execute" : argument === "--verify-only" ? "verify" : "ready"
		} else if (["--source-root", "--destination-root", "--group-id"].includes(argument)) {
			const value = args[++index]
			if (!value || value.startsWith("--") || values.has(argument))
				failure("MIGRATION_INVALID_ARGUMENTS")
			values.set(argument, value)
		} else failure("MIGRATION_INVALID_ARGUMENTS")
	}
	const destinationRoot = values.get("--destination-root")
	const sourceRoot = values.get("--source-root")
	for (const root of [destinationRoot, sourceRoot].filter(value => value !== undefined))
		if (!path.isAbsolute(root!) || path.resolve(root!) !== root || root === path.parse(root!).root)
			failure("MIGRATION_INVALID_ROOT")
	if (!destinationRoot || ((mode === "preview" || mode === "execute") && !sourceRoot))
		failure("MIGRATION_ROOT_REQUIRED")
	if (
		sourceRoot &&
		(sourceRoot === destinationRoot ||
			sourceRoot.startsWith(`${destinationRoot}${path.sep}`) ||
			destinationRoot.startsWith(`${sourceRoot}${path.sep}`))
	)
		failure("MIGRATION_ROOTS_OVERLAP")
	const rawGroup = values.get("--group-id") ?? environment.LOCAL_STORAGE_READABLE_GID ?? "1000"
	if (!/^(?:0|[1-9]\d*)$/.test(rawGroup)) failure("MIGRATION_INVALID_GROUP")
	const groupId = Number(rawGroup)
	if (!Number.isSafeInteger(groupId) || groupId > 2 ** 32 - 2) failure("MIGRATION_INVALID_GROUP")
	return { mode, sourceRoot, destinationRoot, groupId }
}

/** Pin directory components on Linux; never follow a symlink during migration. */
async function pinnedDirectory(directory: string) {
	let handle = await open(path.parse(directory).root, DIRECTORY_FLAGS)
	try {
		let current = path.parse(directory).root
		for (const component of directory.slice(current.length).split(path.sep)) {
			current = path.join(current, component)
			const filename =
				process.platform === "linux" ? `/proc/self/fd/${handle.fd}/${component}` : current
			const next = await open(filename, DIRECTORY_FLAGS)
			if (process.platform !== "linux") {
				const [opened, actual] = await Promise.all([next.stat(), lstat(current)])
				if (actual.isSymbolicLink() || opened.dev !== actual.dev || opened.ino !== actual.ino) {
					await next.close()
					failure("MIGRATION_UNSAFE_DIRECTORY")
				}
			}
			await handle.close()
			handle = next
		}
		return handle
	} catch (error) {
		await handle.close()
		throw error
	}
}

const pinnedPath = (handle: FileHandle, fallback: string) =>
	process.platform === "linux" ? `/proc/self/fd/${handle.fd}` : fallback

async function readExactly(handle: FileHandle, length: number, position = 0) {
	const buffer = Buffer.alloc(length)
	let offset = 0
	while (offset < length) {
		const { bytesRead } = await handle.read(buffer, offset, length - offset, position + offset)
		if (!bytesRead) failure("MIGRATION_SOURCE_TRUNCATED")
		offset += bytesRead
	}
	return buffer
}

function validMetadata(value: unknown): value is Record<string, string> | undefined {
	return (
		value === undefined ||
		(value !== null &&
			typeof value === "object" &&
			!Array.isArray(value) &&
			Object.keys(value).length <= 100 &&
			Object.entries(value).every(
				([key, item]) => key.length <= 1024 && typeof item === "string" && item.length <= 8192
			))
	)
}

async function sourceFile(
	directory: string,
	name: string,
	relativePath: string,
	generation: string | null
) {
	const handle = await open(path.join(directory, name), FILE_FLAGS)
	try {
		const before = await handle.stat()
		if (
			!before.isFile() ||
			before.nlink !== 1 ||
			before.size < PREFIX_BYTES ||
			before.size > PREFIX_BYTES + MAX_HEADER_BYTES + MAX_GENERATED_INVOICE_PDF_BYTES
		)
			failure("MIGRATION_INVALID_ENVELOPE")
		const prefix = await readExactly(handle, PREFIX_BYTES)
		const headerLength = prefix.readUInt32BE(MAGIC.length)
		if (
			!prefix.subarray(0, MAGIC.length).equals(MAGIC) ||
			!headerLength ||
			headerLength > MAX_HEADER_BYTES ||
			PREFIX_BYTES + headerLength > before.size
		)
			failure("MIGRATION_INVALID_ENVELOPE")
		const headerBytes = await readExactly(handle, headerLength, PREFIX_BYTES)
		const header: unknown = JSON.parse(
			new TextDecoder("utf-8", { fatal: true }).decode(headerBytes)
		)
		if (!header || typeof header !== "object" || Array.isArray(header))
			failure("MIGRATION_INVALID_HEADER")
		const value = header as Record<string, unknown>
		if (
			Object.keys(value).some(
				key => !["key", "size", "contentType", "lastModified", "metadata"].includes(key)
			) ||
			typeof value.key !== "string" ||
			!Number.isSafeInteger(value.size) ||
			Number(value.size) < 1 ||
			Number(value.size) > MAX_GENERATED_INVOICE_PDF_BYTES ||
			before.size !== PREFIX_BYTES + headerLength + Number(value.size) ||
			typeof value.contentType !== "string" ||
			!value.contentType.length ||
			value.contentType.length > 255 ||
			/[\r\n]/.test(value.contentType) ||
			typeof value.lastModified !== "string" ||
			!Number.isFinite(Date.parse(value.lastModified)) ||
			!validMetadata(value.metadata)
		)
			failure("MIGRATION_INVALID_HEADER")
		const key = assertLocalStorageKey(value.key as string)
		assertMirrorReference({ key, generation })
		if (`${sha256(key)}.qafile` !== name) failure("MIGRATION_FILENAME_MISMATCH")
		const bytes = await readExactly(handle, Number(value.size), PREFIX_BYTES + headerLength)
		const contentType = value.contentType as string
		validateUpload(
			{ buffer: bytes, size: bytes.length, mimetype: contentType } as Express.Multer.File,
			"supplier-invoices",
			contentType === "application/pdf" ? maxStoredFileBytes(key) : MAX_UPLOAD_BYTES
		)
		const after = await handle.stat()
		if (
			before.size !== after.size ||
			before.mtimeMs !== after.mtimeMs ||
			before.ctimeMs !== after.ctimeMs ||
			after.nlink !== 1
		)
			failure("MIGRATION_SOURCE_CHANGED")
		const record: ReadableLocalObject = {
			key,
			generation,
			size: bytes.length,
			sha256: sha256(bytes),
			contentType,
			lastModified: value.lastModified as string,
			...(value.metadata !== undefined
				? { metadata: value.metadata as Record<string, string> }
				: {}),
		}
		return {
			file: {
				relativePath,
				envelopeSize: before.size,
				envelopeSha256: sha256(Buffer.concat([prefix, headerBytes, bytes])),
				record,
			} satisfies SourceFile,
			bytes,
		}
	} finally {
		await handle.close()
	}
}

export async function inventoryLegacyFiles(root: string): Promise<Inventory> {
	const files: SourceFile[] = []
	const issues: Issue[] = []
	const rootHandle = await pinnedDirectory(root)
	const visit = async (handle: FileHandle, directory: string, relative: string, level: number) => {
		const entries = await opendir(pinnedPath(handle, directory))
		for await (const entry of entries) {
			const relativePath = relative ? `${relative}/${entry.name}` : entry.name
			const filename = path.join(pinnedPath(handle, directory), entry.name)
			try {
				if (entry.isSymbolicLink()) failure("MIGRATION_SOURCE_SYMLINK")
				if (
					(level === 0 && entry.name === ".mirror") ||
					(level === 1 && GENERATION.test(entry.name))
				) {
					const child = await open(filename, DIRECTORY_FLAGS)
					try {
						await visit(child, path.join(directory, entry.name), relativePath, level + 1)
					} finally {
						await child.close()
					}
				} else if ((level === 0 || level === 2) && OBJECT_NAME.test(entry.name)) {
					const generation = level === 2 ? relative.split("/")[1]! : null
					files.push(
						(await sourceFile(pinnedPath(handle, directory), entry.name, relativePath, generation))
							.file
					)
				} else failure("MIGRATION_UNKNOWN_SOURCE_ENTRY")
			} catch (error) {
				issues.push({
					code: error instanceof ReadableMigrationError ? error.code : "MIGRATION_SOURCE_INVALID",
					pathHash: sha256(relativePath),
				})
			}
		}
	}
	try {
		await visit(rootHandle, root, "", 0)
	} finally {
		await rootHandle.close()
	}
	files.sort((left, right) => left.relativePath.localeCompare(right.relativePath))
	return {
		files,
		issues,
		sourceFingerprint: sha256(
			files
				.map(file => JSON.stringify([file.relativePath, file.envelopeSize, file.envelopeSha256]))
				.join("\n")
		),
	}
}

async function readPrivateJson(root: string, name: string) {
	const directory = await pinnedDirectory(path.join(root, ".qcas"))
	try {
		const directoryStat = await directory.stat()
		if (directoryStat.uid !== process.getuid?.() || (directoryStat.mode & 0o777) !== 0o700)
			failure("MIGRATION_UNSAFE_STATE")
		const handle = await open(
			path.join(pinnedPath(directory, path.join(root, ".qcas")), name),
			FILE_FLAGS
		)
		try {
			const stat = await handle.stat()
			if (
				!stat.isFile() ||
				stat.nlink !== 1 ||
				stat.size > 16_384 ||
				stat.uid !== process.getuid?.() ||
				(stat.mode & 0o777) !== 0o600
			)
				failure("MIGRATION_UNSAFE_STATE")
			return JSON.parse((await readExactly(handle, stat.size)).toString("utf8")) as Record<
				string,
				unknown
			>
		} finally {
			await handle.close()
		}
	} finally {
		await directory.close()
	}
}

async function writePrivateJson(root: string, name: string, value: unknown) {
	const directory = await pinnedDirectory(path.join(root, ".qcas"))
	const base = pinnedPath(directory, path.join(root, ".qcas"))
	const temporary = `.migration-${randomUUID()}`
	try {
		const handle = await open(
			path.join(base, temporary),
			constants.O_CREAT | constants.O_EXCL | constants.O_WRONLY | constants.O_NOFOLLOW,
			0o600
		)
		try {
			await handle.writeFile(`${JSON.stringify(value, null, 2)}\n`)
			await handle.sync()
		} finally {
			await handle.close()
		}
		await rename(path.join(base, temporary), path.join(base, name))
		await directory.sync()
	} finally {
		await unlink(path.join(base, temporary)).catch(error => {
			if (!missing(error)) throw error
		})
		await directory.close()
	}
}

async function checkDestination(root: string, groupId: number, allowMissing = false) {
	let directory: FileHandle
	try {
		directory = await pinnedDirectory(root)
	} catch (error) {
		if (allowMissing && missing(error)) {
			const parent = await pinnedDirectory(path.dirname(root))
			await parent.close()
			return false
		}
		throw error
	}
	try {
		const stat = await directory.stat()
		if (stat.uid !== process.getuid?.() || stat.gid !== groupId || (stat.mode & 0o777) !== 0o750)
			failure("MIGRATION_DESTINATION_PERMISSIONS")
		return true
	} finally {
		await directory.close()
	}
}

async function prepareDestination(root: string, groupId: number, inventory: Inventory) {
	await checkDestination(root, groupId)
	const entries: string[] = []
	for await (const entry of await opendir(root)) entries.push(entry.name)
	if (entries.length) {
		const state = await readPrivateJson(root, STATE)
		if (
			state.version !== 1 ||
			state.format !== "readable-v1" ||
			state.sourceFingerprint !== inventory.sourceFingerprint
		)
			failure("MIGRATION_DESTINATION_BINDING_MISMATCH")
	} else {
		await mkdir(path.join(root, ".qcas"), { mode: 0o700 })
		await writePrivateJson(root, STATE, {
			version: 1,
			format: "readable-v1",
			sourceFingerprint: inventory.sourceFingerprint,
			createdAt: new Date().toISOString(),
		})
	}
	// A partially repeated conversion must never retain a prior activation proof.
	const directory = await pinnedDirectory(path.join(root, ".qcas"))
	try {
		await unlink(path.join(pinnedPath(directory, path.join(root, ".qcas")), MARKER)).catch(
			error => {
				if (!missing(error)) throw error
			}
		)
		await directory.sync()
	} finally {
		await directory.close()
	}
}

function sameRecord(expected: ReadableLocalObject, actual: ReadableLocalObject) {
	const metadata = (value?: Record<string, string>) =>
		JSON.stringify(Object.entries(value ?? {}).sort(([a], [b]) => a.localeCompare(b)))
	return (
		expected.key === actual.key &&
		expected.generation === actual.generation &&
		expected.sha256 === actual.sha256 &&
		expected.size === actual.size &&
		expected.contentType === actual.contentType &&
		expected.lastModified === actual.lastModified &&
		metadata(expected.metadata) === metadata(actual.metadata)
	)
}

async function verifyFile(provider: ReadableLocalProvider, file: SourceFile) {
	const signal = AbortSignal.timeout(60_000)
	const metadata = await provider.getMetadata(file.record, signal)
	if (!sameRecord(file.record, metadata)) failure("MIGRATION_DESTINATION_METADATA_MISMATCH")
	const bytes = await provider.get(file.record, file.record.size, signal)
	if (bytes.length !== file.record.size || sha256(bytes) !== file.record.sha256)
		failure("MIGRATION_DESTINATION_HASH_MISMATCH")
}

async function rereadSource(root: string, file: SourceFile) {
	const directory = await pinnedDirectory(path.join(root, path.dirname(file.relativePath)))
	try {
		const value = await sourceFile(
			pinnedPath(directory, path.join(root, path.dirname(file.relativePath))),
			path.basename(file.relativePath),
			file.relativePath,
			file.record.generation
		)
		if (
			value.file.envelopeSha256 !== file.envelopeSha256 ||
			!sameRecord(file.record, value.file.record)
		)
			failure("MIGRATION_SOURCE_CHANGED")
		return value.bytes
	} finally {
		await directory.close()
	}
}

export async function runReadableMigrationCommand(args: string[], environment = process.env) {
	const options = parseReadableMigrationArguments(args, environment)
	if (options.mode === "ready") {
		await checkReadableStorageReady(options.destinationRoot, options.groupId)
		return { status: "ready" as const }
	}
	const inventory = options.sourceRoot ? await inventoryLegacyFiles(options.sourceRoot) : undefined
	const issuesByCode: Record<string, number> = {}
	for (const issue of inventory?.issues ?? [])
		issuesByCode[issue.code] = (issuesByCode[issue.code] ?? 0) + 1
	if (inventory?.issues.length)
		return {
			status: "incomplete" as const,
			fileCount: inventory.files.length,
			issueCount: inventory.issues.length,
			issuesByCode,
		}
	if (options.mode === "preview") {
		await checkDestination(options.destinationRoot, options.groupId, true)
		return {
			status: "preview" as const,
			fileCount: inventory!.files.length,
			sourceFingerprint: inventory!.sourceFingerprint,
			issueCount: 0,
		}
	}
	const provider = new ReadableLocalProvider(options.destinationRoot, { groupId: options.groupId })
	if (options.mode === "verify") {
		await checkReadableStorageReady(options.destinationRoot, options.groupId)
		const marker = await readPrivateJson(options.destinationRoot, MARKER)
		if (inventory) {
			if (
				marker.sourceFingerprint !== inventory.sourceFingerprint ||
				marker.fileCount !== inventory.files.length
			)
				failure("MIGRATION_SOURCE_CHANGED")
			for (const file of inventory.files) await verifyFile(provider, file)
		}
		const result = await provider.verifyAll(AbortSignal.timeout(60 * 60_000))
		return { status: "verified" as const, fileCount: result.fileCount }
	}
	await prepareDestination(options.destinationRoot, options.groupId, inventory!)
	for (const file of inventory!.files) {
		const bytes = await rereadSource(options.sourceRoot!, file)
		const signal = AbortSignal.timeout(60_000)
		if (file.record.generation === null)
			await provider.importLegacy({ ...file.record, generation: null }, bytes, signal)
		else await provider.put({ ...file.record, generation: file.record.generation }, bytes, signal)
		await verifyFile(provider, file)
	}
	const after = await inventoryLegacyFiles(options.sourceRoot!)
	if (after.issues.length || after.sourceFingerprint !== inventory!.sourceFingerprint)
		failure("MIGRATION_SOURCE_CHANGED")
	const verification = await provider.verifyAll(AbortSignal.timeout(60 * 60_000))
	if (verification.fileCount !== inventory!.files.length)
		failure("MIGRATION_DESTINATION_COUNT_MISMATCH")
	await writePrivateJson(options.destinationRoot, "migration-report.json", {
		version: 1,
		format: "readable-v1",
		sourceFingerprint: inventory!.sourceFingerprint,
		fileCount: inventory!.files.length,
		legacyFileCount: inventory!.files.filter(file => file.record.generation === null).length,
		generationFileCount: inventory!.files.filter(file => file.record.generation !== null).length,
		totalContentBytes: inventory!.files.reduce((total, file) => total + file.record.size, 0),
		verification: "Every source envelope and destination payload, identity, and metadata verified",
	})
	const marker: Marker = {
		version: 1,
		format: "readable-v1",
		completedAt: new Date().toISOString(),
		fileCount: inventory!.files.length,
		sourceFingerprint: inventory!.sourceFingerprint,
	}
	await writePrivateJson(options.destinationRoot, MARKER, marker)
	await checkReadableStorageReady(options.destinationRoot, options.groupId)
	return {
		status: "complete" as const,
		fileCount: inventory!.files.length,
		sourceFingerprint: inventory!.sourceFingerprint,
	}
}

if (require.main === module) {
	if (process.argv.slice(2).join(" ") === "--help") {
		process.stdout.write(
			"Usage: migrate-readable-command --source-root PATH --destination-root PATH [--group-id GID] [--execute|--verify-only|--check-ready]\nDefault: read-only preview. --verify-only and --check-ready allow destination-only operation. Stop all writers before migration; use a fresh staging destination.\n"
		)
	} else {
		runReadableMigrationCommand(process.argv.slice(2))
			.then(result => {
				process.stdout.write(`${JSON.stringify(result)}\n`)
				process.exitCode = result.status === "incomplete" ? 2 : 0
			})
			.catch(error => {
				process.stderr.write(
					`${JSON.stringify({ status: "failed", code: error instanceof ReadableMigrationError ? error.code : "MIGRATION_FAILED" })}\n`
				)
				process.exitCode = 1
			})
	}
}
