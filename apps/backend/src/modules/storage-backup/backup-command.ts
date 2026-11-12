import { ConfigService } from "@nestjs/config"
import { createHash, randomUUID } from "node:crypto"
import { constants } from "node:fs"
import { lstat, mkdir, open, readFile, rename } from "node:fs/promises"
import path from "node:path"
import { Pool, type PoolClient } from "pg"

import { databaseConnectionOptions } from "@repo/db/client"

import { S3Service } from "../s3/s3.service"
import { resolveMirrorSessionDatabaseUrl } from "../storage-mirror/mirror-manifest"
import { inspectMirrorSchema } from "../storage-mirror/schema-command"
import { maxStoredFileBytes } from "../upload/upload-policy"
import { inventoryDatabase, inventoryOwnedCloudObjects } from "./backup-inventory"
import {
	FileInventory,
	parseBackupArguments,
	StorageBackupError,
	type BackupIssue,
	type ReferenceConfiguration,
} from "./backup-model"
import {
	dumpDatabase,
	hashFile,
	privateDirectory,
	privateJson,
	type BackupProcessRunner,
} from "./backup-process"

type LocalCopy = {
	status: "copied" | "verified" | "deleted"
	sha256?: string
	size?: number
	generation?: string
}
export interface BackupStorage {
	backfillLocalFile(key: string, expectedSha256?: string): Promise<LocalCopy>
	listCloudFilesForBackup(
		prefix: string,
		continuationToken?: string
	): Promise<{ keys: string[]; nextToken?: string }>
	getFile(key: string, maxBytes: number, signal?: AbortSignal): Promise<Buffer>
	getFileMetadata(key: string): Promise<{ contentType?: string; metadata?: Record<string, string> }>
	onModuleDestroy?(): void
}
type SavedFile = LocalCopy & {
	key: string
	filename?: string
	contentType?: string
	metadata?: Record<string, string>
}
type BackupState = {
	version: 1
	runId: string
	binding: string
	coverage: "database-only" | "database-and-current-files"
	complete: boolean
	files: Record<string, SavedFile>
	issues: BackupIssue[]
	createdAt: string
	expectedFiles?: unknown[]
}
interface Dependencies {
	storageFactory?: (environment: NodeJS.ProcessEnv) => BackupStorage
	runProcess?: BackupProcessRunner
	inspectMirror?: typeof inspectMirrorSchema
}

const sha = (value: string | Buffer) => createHash("sha256").update(value).digest("hex")
const issueFor = (code: string, key: string): BackupIssue => ({
	code,
	source: "file-copy",
	referenceHash: sha(key),
})

async function beginSnapshot(client: PoolClient) {
	await client.query("BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY")
	await client.query("SET LOCAL statement_timeout='60s'; SET LOCAL lock_timeout='10s'")
}

async function saveBytes(directory: string, bytes: Buffer, expectedHash: string) {
	if (sha(bytes) !== expectedHash) throw new StorageBackupError("BACKUP_FILE_CHANGED")
	const filename = path.join(directory, `${expectedHash}.blob`)
	try {
		const info = await lstat(filename)
		if (!info.isFile() || info.isSymbolicLink() || info.nlink !== 1)
			throw new StorageBackupError("BACKUP_UNSAFE_FILE")
		const evidence = await hashFile(filename)
		if (evidence.sha256 !== expectedHash || evidence.bytes !== bytes.length)
			throw new StorageBackupError("BACKUP_FILE_CORRUPT")
		return `files/${expectedHash}.blob`
	} catch (error) {
		if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error
	}
	const temporary = `${filename}.${randomUUID()}.tmp`
	const handle = await open(
		temporary,
		constants.O_CREAT | constants.O_EXCL | constants.O_WRONLY | constants.O_NOFOLLOW,
		0o600
	)
	try {
		await handle.writeFile(bytes)
		await handle.sync()
	} finally {
		await handle.close()
	}
	await rename(temporary, filename)
	const folder = await open(
		directory,
		constants.O_RDONLY | constants.O_DIRECTORY | constants.O_NOFOLLOW
	)
	try {
		await folder.sync()
	} finally {
		await folder.close()
	}
	return `files/${expectedHash}.blob`
}

/** An explicit operator function. It never bootstraps the application or financial schedulers. */
export async function runStorageBackupCommand(
	args: string[],
	environment: NodeJS.ProcessEnv,
	dependencies: Dependencies = {}
) {
	const options = parseBackupArguments(args, environment)
	if (options.help) return { status: "help" as const }
	const mirrorUrl = options.databaseOnly ? undefined : resolveMirrorSessionDatabaseUrl(environment)
	const databaseUrl =
		environment.STORAGE_BACKUP_DATABASE_URL ||
		mirrorUrl ||
		environment.STORAGE_MIRROR_DATABASE_URL ||
		environment.REALTIME_DATABASE_URL ||
		environment.DATABASE_URL
	if (!databaseUrl) throw new StorageBackupError("BACKUP_DATABASE_CONFIGURATION_REQUIRED")
	const connection = databaseConnectionOptions(databaseUrl, environment)
	const url = new URL(connection.connectionString!)
	if (!options.databaseOnly) {
		const mirror = new URL(mirrorUrl!)
		if (
			["host", "hostaddr", "port", "database", "dbname", "service"].some(key =>
				url.searchParams.has(key)
			) ||
			url.hostname !== mirror.hostname ||
			(url.port || "5432") !== (mirror.port || "5432") ||
			url.pathname !== mirror.pathname
		)
			throw new StorageBackupError("BACKUP_DATABASE_DESTINATION_MISMATCH")
	}
	const pool = new Pool({
		...connection,
		max: 2,
		connectionTimeoutMillis: 10000,
		idleTimeoutMillis: 10000,
	})
	let connectionLost = false
	pool.on("error", () => {
		connectionLost = true
	})
	const client = await pool.connect().catch(async () => {
		await pool.end()
		throw new StorageBackupError("BACKUP_DATABASE_CONNECTION_FAILED")
	})
	client.on("error", () => {
		connectionLost = true
	})
	let state: BackupState | undefined
	let runDirectory: string | undefined
	let advisoryLock: string | undefined
	let storage: BackupStorage | undefined
	const runId =
		options.runId || `${new Date().toISOString().replace(/[:.]/g, "-")}-${randomUUID().slice(0, 8)}`
	const config: ReferenceConfiguration = {
		bucket: environment.AWS_S3_BUCKET_NAME || environment.S3_BUCKET_NAME,
		region: environment.AWS_REGION,
		endpoint: environment.AWS_ENDPOINT,
		appUrl: environment.FRONTEND_URL || environment.APP_URL,
	}
	const binding = sha(
		JSON.stringify({
			database: [url.hostname, url.port || "5432", url.pathname],
			node: environment.STORAGE_MIRROR_NODE_ID,
			config,
			databaseOnly: options.databaseOnly,
		})
	)
	try {
		if (!options.databaseOnly && options.execute) {
			if (environment.FILE_STORAGE_MODE !== "mirror")
				throw new StorageBackupError("BACKUP_MIRROR_MODE_REQUIRED")
			if ((await (dependencies.inspectMirror ?? inspectMirrorSchema)(pool)).status !== "compatible")
				throw new StorageBackupError("BACKUP_MIRROR_SCHEMA_REQUIRED")
		}
		storage = options.databaseOnly
			? undefined
			: (dependencies.storageFactory ?? (env => new S3Service(new ConfigService(env))))(environment)
		await beginSnapshot(client)
		const { rows: identity } = await client.query<{
			server_version_num: string
			recovery: boolean
		}>(
			"SELECT current_setting('server_version_num') AS server_version_num,pg_is_in_recovery() AS recovery"
		)
		if (identity[0]?.recovery) throw new StorageBackupError("BACKUP_WRITER_DATABASE_REQUIRED")
		const initial = options.databaseOnly
			? new FileInventory(config)
			: await inventoryDatabase(client, config)
		await client.query("COMMIT")
		if (storage)
			await inventoryOwnedCloudObjects(initial, storage.listCloudFilesForBackup.bind(storage))
		if (!options.execute)
			return {
				status: "plan" as const,
				coverage: options.databaseOnly ? "database-only" : "database-and-current-files",
				...initial.summary(),
				existingDataChanged: false,
				nextStep:
					"Run with --execute to save a private recovery bundle on the configured data disk.",
			}
		advisoryLock = BigInt(
			`0x${sha(`qcas-storage-backup:${binding}:${runId}`).slice(0, 15)}`
		).toString()
		const { rows: lock } = await client.query<{ locked: boolean }>(
			"SELECT pg_try_advisory_lock($1::bigint) AS locked",
			[advisoryLock]
		)
		if (!lock[0]?.locked) {
			advisoryLock = undefined
			throw new StorageBackupError("BACKUP_RUN_BUSY")
		}
		await privateDirectory(options.outputRoot)
		runDirectory = path.join(options.outputRoot, runId)
		if (options.resume) {
			await privateDirectory(runDirectory)
			const filename = path.join(runDirectory, "checkpoint.json")
			const info = await lstat(filename)
			if (
				!info.isFile() ||
				info.isSymbolicLink() ||
				info.size > 32 * 1024 * 1024 ||
				info.mode & 0o077
			)
				throw new StorageBackupError("BACKUP_UNSAFE_CHECKPOINT")
			const candidate = JSON.parse(await readFile(filename, "utf8")) as BackupState
			if (
				!candidate ||
				candidate.version !== 1 ||
				candidate.runId !== runId ||
				candidate.binding !== binding ||
				candidate.coverage !==
					(options.databaseOnly ? "database-only" : "database-and-current-files") ||
				typeof candidate.complete !== "boolean" ||
				typeof candidate.createdAt !== "string" ||
				!candidate.files ||
				typeof candidate.files !== "object" ||
				Array.isArray(candidate.files) ||
				!Array.isArray(candidate.issues) ||
				candidate.issues.some(
					issue => !issue || typeof issue.code !== "string" || typeof issue.source !== "string"
				)
			)
				throw new StorageBackupError("BACKUP_RESUME_BINDING_MISMATCH")
			state = candidate
		} else {
			await mkdir(runDirectory, { mode: 0o700 })
			state = {
				version: 1,
				runId,
				binding,
				coverage: options.databaseOnly ? "database-only" : "database-and-current-files",
				complete: false,
				files: {},
				issues: [],
				createdAt: new Date().toISOString(),
			}
		}
		await privateDirectory(path.join(runDirectory, "files"), true)
		state.complete = false
		state.files = {}
		state.issues = [...initial.issues]
		state.expectedFiles = [...initial.files.values()]
		await privateJson(path.join(runDirectory, "checkpoint.json"), state)
		if (storage)
			for (const file of initial.files.values()) {
				try {
					const result = await storage.backfillLocalFile(file.key, file.expectedSha256)
					if (result.status !== "deleted") {
						if (!result.sha256 || !/^[a-f0-9]{64}$/.test(result.sha256) || !result.generation)
							throw new StorageBackupError("BACKUP_COPY_EVIDENCE_INVALID")
						if (file.expectedSize !== undefined && file.expectedSize !== result.size)
							throw new StorageBackupError("BACKUP_FILE_SIZE_MISMATCH")
						const bytes = await storage.getFile(
							file.key,
							maxStoredFileBytes(file.key),
							AbortSignal.timeout(60000)
						)
						if (bytes.length !== result.size)
							throw new StorageBackupError("BACKUP_FILE_SIZE_MISMATCH")
						const filename = await saveBytes(path.join(runDirectory, "files"), bytes, result.sha256)
						const metadata = await storage.getFileMetadata(file.key)
						state.files[file.key] = { key: file.key, ...result, filename, ...metadata }
					} else state.files[file.key] = { key: file.key, ...result }
				} catch {
					state.issues.push(issueFor("FILE_LOCAL_COPY_FAILED", file.key))
					delete state.files[file.key]
				}
				// Reverify on resume; a previous checkpoint is not proof its bytes survived.
				await privateJson(path.join(runDirectory, "checkpoint.json"), state)
			}
		// Legacy imports publish new manifest pointers. The database snapshot is
		// deliberately AFTER backfill so those pointers are inside the recovery dump.
		await beginSnapshot(client)
		const final = options.databaseOnly ? initial : await inventoryDatabase(client, config)
		if (storage)
			await inventoryOwnedCloudObjects(final, storage.listCloudFilesForBackup.bind(storage))
		state.issues.push(...final.issues)
		state.expectedFiles = [...final.files.values()]
		for (const file of final.files.values()) {
			const copied = state.files[file.key]
			if (
				!copied ||
				(file.sources.includes("mirror-tombstone")
					? copied.status !== "deleted"
					: copied.status === "deleted" ||
						(file.expectedSha256 && file.expectedSha256 !== copied.sha256) ||
						(file.generation && file.generation !== copied.generation))
			)
				state.issues.push(issueFor("FILE_CHANGED_OR_ADDED_DURING_BACKUP", file.key))
		}
		const { rows: snapshots } = await client.query<{ snapshot: string }>(
			"SELECT pg_export_snapshot() AS snapshot"
		)
		const snapshot = snapshots[0]?.snapshot
		if (!snapshot || !/^[a-f0-9]+-[a-f0-9]+-[0-9]+$/i.test(snapshot))
			throw new StorageBackupError("BACKUP_SNAPSHOT_INVALID")
		const database = await dumpDatabase({
			connection,
			snapshot,
			serverVersion: Number(identity[0]!.server_version_num),
			directory: runDirectory,
			environment,
			runProcess: dependencies.runProcess,
		})
		await client.query("COMMIT")
		if (connectionLost) throw new StorageBackupError("BACKUP_CONNECTION_LOST")
		state.complete = state.issues.length === 0
		const report = {
			...state,
			database,
			completedAt: new Date().toISOString(),
			inventory: final.summary(),
			storageNodeId: environment.STORAGE_MIRROR_NODE_ID ?? null,
			fileCoverage:
				"Current manifest files, persisted app file references and the configured bucket's known-company prefixes; unrelated bucket objects and retained noncurrent generations are excluded.",
			consistency:
				"The database dump and its final reference inventory use one PostgreSQL snapshot. Files are individually hash verified; pause writers for a single database/files recovery point.",
			restore:
				"Restore the custom PostgreSQL dump into a separate empty database. Keep this manifest, its files folder and the stable storage node identity. Restore each file using its logical key, generation, content type and hash through the local generation provider; do not raw-copy blobs into the runtime uploads folder.",
		}
		await privateJson(path.join(runDirectory, `report-${Date.now()}-${randomUUID()}.json`), report)
		await privateJson(path.join(runDirectory, "checkpoint.json"), report)
		return {
			status: state.complete ? ("complete" as const) : ("incomplete" as const),
			runId,
			coverage: state.coverage,
			filesSaved: Object.keys(state.files).length,
			issueCount: state.issues.length,
			databaseBytes: database.bytes,
			databaseSha256: database.sha256,
		}
	} catch (error) {
		await client.query("ROLLBACK").catch(() => undefined)
		if (state && runDirectory) {
			state.complete = false
			state.issues.push({
				code: error instanceof StorageBackupError ? error.code : "BACKUP_EXECUTION_FAILED",
				source: "command",
			})
			await privateJson(path.join(runDirectory, "checkpoint.json"), state).catch(() => undefined)
		}
		throw error
	} finally {
		storage?.onModuleDestroy?.()
		if (advisoryLock)
			await client
				.query("SELECT pg_advisory_unlock($1::bigint)", [advisoryLock])
				.catch(() => undefined)
		client.release()
		await pool.end()
	}
}

export function storageBackupExitCode(result: { status: string }) {
	return result.status === "incomplete" ? 2 : 0
}

if (require.main === module)
	void runStorageBackupCommand(process.argv.slice(2), process.env)
		.then(result => {
			if (result.status === "help")
				console.log(
					"Preview current data: [--database-only] [--output-root /data/backups]. Save: add --execute [--run-id NAME]. Resume and reverify: --execute --resume NAME. No database writer is changed, and no source files are deleted."
				)
			else {
				console.log(JSON.stringify(result))
				process.exitCode = storageBackupExitCode(result)
			}
		})
		.catch((error: unknown) => {
			console.error(
				JSON.stringify({
					status: "error",
					code: error instanceof StorageBackupError ? error.code : "BACKUP_COMMAND_FAILED",
				})
			)
			process.exitCode = 1
		})
