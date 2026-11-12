import { spawn } from "node:child_process"
import { createHash, randomUUID } from "node:crypto"
import { constants, createReadStream } from "node:fs"
import { chmod, lstat, mkdir, open, rename, unlink } from "node:fs/promises"
import path from "node:path"
import type { PoolConfig } from "pg"

import { StorageBackupError } from "./backup-model"

export async function privateDirectory(directory: string, create = false) {
	let current = path.parse(directory).root
	for (const part of path.resolve(directory).slice(current.length).split(path.sep)) {
		current = path.join(current, part)
		if (create)
			await mkdir(current, { mode: 0o700 }).catch(error => {
				if ((error as NodeJS.ErrnoException).code !== "EEXIST") throw error
			})
		const info = await lstat(current)
		if (info.isSymbolicLink() || !info.isDirectory())
			throw new StorageBackupError("BACKUP_UNSAFE_DIRECTORY")
	}
	const info = await lstat(directory)
	if ((typeof process.getuid === "function" && info.uid !== process.getuid()) || info.mode & 0o077)
		throw new StorageBackupError("BACKUP_DIRECTORY_NOT_PRIVATE")
}

export async function privateJson(filename: string, value: unknown) {
	const temporary = `${filename}.${randomUUID()}.tmp`
	const handle = await open(
		temporary,
		constants.O_CREAT | constants.O_EXCL | constants.O_WRONLY | constants.O_NOFOLLOW,
		0o600
	)
	try {
		await handle.writeFile(`${JSON.stringify(value, null, 2)}\n`)
		await handle.sync()
	} finally {
		await handle.close()
	}
	await rename(temporary, filename)
	const directory = await open(
		path.dirname(filename),
		constants.O_RDONLY | constants.O_DIRECTORY | constants.O_NOFOLLOW
	)
	try {
		await directory.sync()
	} finally {
		await directory.close()
	}
}

export async function hashFile(filename: string) {
	const hash = createHash("sha256")
	let bytes = 0
	for await (const chunk of createReadStream(filename)) {
		hash.update(chunk)
		bytes += chunk.length
	}
	return { sha256: hash.digest("hex"), bytes }
}

export type ProcessResult = { output: string }
export function runPrivateProcess(
	command: string,
	args: string[],
	environment: NodeJS.ProcessEnv,
	timeoutMs = 60 * 60 * 1000
): Promise<ProcessResult> {
	return new Promise((resolve, reject) => {
		const child = spawn(command, args, { env: environment, stdio: ["ignore", "pipe", "pipe"] })
		let output = ""
		let settled = false
		const timer = setTimeout(() => child.kill("SIGTERM"), timeoutMs)
		const force = setTimeout(() => child.kill("SIGKILL"), timeoutMs + 5000)
		child.stdout.on("data", (part: Buffer) => {
			if (output.length < 4096) output += part.toString().slice(0, 4096 - output.length)
		})
		// Tool stderr may contain connection strings or filenames. Never forward it.
		child.stderr.resume()
		child.on("error", () => {
			if (settled) return
			settled = true
			clearTimeout(timer)
			clearTimeout(force)
			reject(new StorageBackupError("BACKUP_TOOL_UNAVAILABLE"))
		})
		child.on("close", code => {
			if (settled) return
			settled = true
			clearTimeout(timer)
			clearTimeout(force)
			if (code === 0) resolve({ output })
			else reject(new StorageBackupError("BACKUP_TOOL_FAILED"))
		})
	})
}

export type BackupProcessRunner = typeof runPrivateProcess

export async function dumpDatabase(options: {
	connection: PoolConfig
	snapshot: string
	serverVersion: number
	directory: string
	environment: NodeJS.ProcessEnv
	runProcess?: BackupProcessRunner
}) {
	const run = options.runProcess ?? runPrivateProcess
	const dump = options.environment.STORAGE_BACKUP_PG_DUMP || "pg_dump"
	const restore = options.environment.STORAGE_BACKUP_PG_RESTORE || "pg_restore"
	const versions = await Promise.all([
		run(dump, ["--version"], options.environment, 10000),
		run(restore, ["--version"], options.environment, 10000),
	])
	const majors = versions.map(result => Number(/\b(\d+)(?:\.\d+)*\b/.exec(result.output)?.[1]))
	if (
		!majors.every(
			major => Number.isInteger(major) && major >= Math.floor(options.serverVersion / 10000)
		) ||
		majors[0] !== majors[1]
	)
		throw new StorageBackupError("BACKUP_POSTGRES_CLIENT_INCOMPATIBLE")
	if (!options.connection.connectionString)
		throw new StorageBackupError("BACKUP_DATABASE_CONFIGURATION_REQUIRED")
	const url = new URL(options.connection.connectionString)
	const tls = options.connection.ssl
	const env = {
		...options.environment,
		PGHOST: url.hostname,
		PGPORT: url.port || "5432",
		PGDATABASE: decodeURIComponent(url.pathname.slice(1)),
		PGUSER: decodeURIComponent(url.username),
		PGPASSWORD: decodeURIComponent(url.password),
		PGSSLMODE:
			tls === false
				? "disable"
				: typeof tls === "object" && tls.rejectUnauthorized === false
					? "require"
					: "verify-full",
		PGCONNECT_TIMEOUT: "10",
		PGOPTIONS: "-c default_transaction_read_only=on",
	}
	const privateTlsPaths: string[] = []
	if (typeof tls === "object")
		for (const [name, value] of [
			["PGSSLROOTCERT", tls.ca],
			["PGSSLCERT", tls.cert],
			["PGSSLKEY", tls.key],
		] as const) {
			if (!value) continue
			const filename = path.join(options.directory, `.${name.toLowerCase()}-${randomUUID()}`)
			const handle = await open(
				filename,
				constants.O_CREAT | constants.O_EXCL | constants.O_WRONLY | constants.O_NOFOLLOW,
				0o600
			)
			try {
				await handle.writeFile(Array.isArray(value) ? value.join("\n") : (value as string | Buffer))
			} finally {
				await handle.close()
			}
			privateTlsPaths.push(filename)
			;(env as NodeJS.ProcessEnv)[name] = filename
		}
	const name = `database-${Date.now()}-${randomUUID()}.dump`
	const temporary = path.join(options.directory, `.${name}.partial`)
	const filename = path.join(options.directory, name)
	const placeholder = await open(
		temporary,
		constants.O_CREAT | constants.O_EXCL | constants.O_WRONLY | constants.O_NOFOLLOW,
		0o600
	)
	await placeholder.close()
	try {
		await run(
			dump,
			[
				"--format=custom",
				"--no-password",
				"--lock-wait-timeout=10s",
				`--snapshot=${options.snapshot}`,
				`--file=${temporary}`,
			],
			env
		)
		await chmod(temporary, 0o600)
		await run(restore, ["--list", temporary], options.environment, 60000)
		const evidence = await hashFile(temporary)
		if (evidence.bytes < 100) throw new StorageBackupError("BACKUP_DUMP_INVALID")
		const handle = await open(temporary, constants.O_RDONLY | constants.O_NOFOLLOW)
		try {
			await handle.sync()
		} finally {
			await handle.close()
		}
		await rename(temporary, filename)
		return {
			filename: name,
			...evidence,
			format: "postgresql-custom" as const,
			archiveInventoryVerified: true,
		}
	} catch (error) {
		await unlink(temporary).catch(() => undefined)
		throw error
	} finally {
		await Promise.all(privateTlsPaths.map(filename => unlink(filename).catch(() => undefined)))
	}
}
