import { constants } from "node:fs"
import { lstat, open, realpath } from "node:fs/promises"
import path from "node:path"

import { LocalGenerationProvider, type MirrorBlobProvider } from "../s3/mirror-provider"
import { ReadableLocalProvider } from "./readable-local-provider"

export function readableStorageGroupId(value?: string): number {
	const input = value ?? String(process.getgid?.() ?? 0)
	if (!/^(?:0|[1-9]\d{0,9})$/.test(input)) throw new Error("Invalid readable storage group")
	const groupId = Number(input)
	if (!Number.isSafeInteger(groupId) || groupId > 4_294_967_294)
		throw new Error("Invalid readable storage group")
	return groupId
}

/** The marker is created only after the offline source migration verifies. */
export async function checkReadableStorageReady(root: string, groupId: number): Promise<void> {
	const resolved = path.resolve(root)
	if (resolved === path.parse(resolved).root || (await realpath(resolved)) !== resolved)
		throw new Error("Readable storage requires a real private directory")
	const uid = process.getuid?.()
	if (uid === undefined) throw new Error("Readable local storage requires a Unix filesystem")
	const information = await lstat(resolved)
	if (
		!information.isDirectory() ||
		information.isSymbolicLink() ||
		information.uid !== uid ||
		information.gid !== groupId ||
		(information.mode & 0o777) !== 0o750
	)
		throw new Error("Readable storage directory has unsafe permissions")
	const metadata = path.join(resolved, ".qcas")
	const privateDirectory = await lstat(metadata)
	if (
		!privateDirectory.isDirectory() ||
		privateDirectory.isSymbolicLink() ||
		privateDirectory.uid !== uid ||
		(privateDirectory.mode & 0o777) !== 0o700
	)
		throw new Error("Readable storage metadata has unsafe permissions")
	const marker = await open(
		path.join(metadata, "migration-complete.json"),
		constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK
	)
	try {
		const stat = await marker.stat()
		if (
			!stat.isFile() ||
			stat.nlink !== 1 ||
			stat.uid !== uid ||
			(stat.mode & 0o777) !== 0o600 ||
			stat.size < 1 ||
			stat.size > 16_384
		)
			throw new Error("Readable storage migration marker is invalid")
		const value: unknown = JSON.parse(await marker.readFile("utf8"))
		if (!value || typeof value !== "object" || Array.isArray(value))
			throw new Error("Readable storage migration marker is invalid")
		const state = value as Record<string, unknown>
		if (
			state.version !== 1 ||
			state.format !== "readable-v1" ||
			typeof state.completedAt !== "string" ||
			!Number.isFinite(Date.parse(state.completedAt)) ||
			!Number.isSafeInteger(state.fileCount) ||
			Number(state.fileCount) < 0 ||
			typeof state.sourceFingerprint !== "string" ||
			!/^[a-f0-9]{64}$/.test(state.sourceFingerprint)
		)
			throw new Error("Readable storage migration is incomplete")
	} finally {
		await marker.close()
	}
}

export async function createConfiguredLocalProvider(options: {
	root: string
	format?: string
	readableGroupId?: string
}): Promise<{ provider: MirrorBlobProvider; readiness?: () => Promise<void> }> {
	const format = options.format ?? "qafile"
	if (format === "qafile") return { provider: new LocalGenerationProvider(options.root) }
	if (format !== "readable-v1") throw new Error("Unsupported local storage format")
	const groupId = readableStorageGroupId(options.readableGroupId)
	const readiness = () => checkReadableStorageReady(options.root, groupId)
	await readiness()
	const raw = new ReadableLocalProvider(options.root, { groupId })
	// Startup, every operation and health probes require the completed migration.
	// A direct Docker restart therefore cannot silently select an empty directory.
	const provider: MirrorBlobProvider = {
		async put(record, bytes, signal) {
			signal.throwIfAborted()
			await readiness()
			return raw.put(record, bytes, signal)
		},
		async get(record, maxBytes, signal) {
			signal.throwIfAborted()
			await readiness()
			return raw.get(record, maxBytes, signal)
		},
		async delete(record, signal) {
			signal.throwIfAborted()
			await readiness()
			return raw.delete(record, signal)
		},
	}
	return { provider, readiness }
}
