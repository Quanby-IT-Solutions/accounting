import { createHash, randomUUID } from "node:crypto"
import { constants } from "node:fs"
import {
	link,
	lstat,
	mkdir,
	open,
	opendir,
	rename,
	unlink,
	type FileHandle,
} from "node:fs/promises"
import path from "node:path"

import { assertReadLimit } from "../s3/local-storage"
import {
	assertMirrorReference,
	type MirrorBlobProvider,
	type MirrorObject,
	type MirrorObjectReference,
} from "../s3/mirror-provider"
import { MAX_UPLOAD_BYTES, maxStoredFileBytes, validateUpload } from "../upload/upload-policy"

export type ReadableLocalObject = Omit<MirrorObject, "generation"> & {
	generation: string | null
	lastModified?: string
}

export interface ReadableLocalMetadata extends ReadableLocalObject {
	version: 1
	lastModified: string
	payload: string
}

const HASH = /^[a-f0-9]{64}$/
// A valid 64 KiB legacy envelope header gains generation/hash/payload fields.
const MAX_METADATA = 128 * 1024
const DIRECTORY_FLAGS = constants.O_RDONLY | constants.O_DIRECTORY | constants.O_NOFOLLOW
const READ_FLAGS = constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK
const extensions: Record<string, readonly string[]> = {
	"application/pdf": [".pdf"],
	"image/png": [".png"],
	"image/jpeg": [".jpg", ".jpeg"],
	"image/webp": [".webp"],
	"image/tiff": [".tif", ".tiff"],
}
const digest = (bytes: Buffer | string) => createHash("sha256").update(bytes).digest("hex")
const missing = (error: unknown) => (error as NodeJS.ErrnoException)?.code === "ENOENT"
const notFound = () => Object.assign(new Error("Stored file not found"), { name: "NotFound" })

function metadataValid(value: unknown): value is Record<string, string> | undefined {
	return (
		value === undefined ||
		(value !== null &&
			typeof value === "object" &&
			!Array.isArray(value) &&
			Object.keys(value).length <= 100 &&
			Object.entries(value).every(
				([name, item]) => name.length <= 1024 && typeof item === "string" && item.length <= 8192
			))
	)
}

function cleanName(value: string, fallback: string, maximum = 80) {
	let result = value
		.normalize("NFKC")
		.replace(/\p{C}/gu, "")
		.replace(/[^\p{L}\p{N} ._()-]/gu, "_")
		.replace(/[ _]+/g, " ")
		.replace(/^[ .]+|[ .]+$/g, "")
	while (Buffer.byteLength(result) > maximum) result = Array.from(result).slice(0, -1).join("")
	return result.replace(/^[ .]+|[ .]+$/g, "") || fallback
}

/** Original filenames are display information, never filesystem paths. */
export function readablePayloadPath(record: ReadableLocalObject) {
	assertMirrorReference(record)
	const parts = record.key.split("/")
	if (parts.length > 32 || !metadataValid(record.metadata)) throw new Error("Invalid file metadata")
	const metadata = Object.fromEntries(
		Object.entries(record.metadata ?? {}).map(([name, value]) => [name.toLowerCase(), value])
	)
	const original = (metadata.originalname || metadata.filename || parts.at(-1)!)
		.split(/[\\/]/)
		.at(-1)!
	const filename = cleanName(original, "upload", 150)
	const permitted = Object.hasOwn(extensions, record.contentType)
		? extensions[record.contentType]
		: undefined
	if (!permitted) throw new Error("Unsupported readable file type")
	const originalExtension = path.extname(filename).toLowerCase()
	const extension = permitted.includes(originalExtension) ? originalExtension : permitted[0]!
	const stem = cleanName(path.basename(filename, path.extname(filename)), "upload", 110)
	return [
		...parts.slice(0, -1).map(part => cleanName(part, "folder")),
		`${stem}--${digest(record.key)}--${record.generation ?? "legacy"}${extension}`,
	].join("/")
}

function canonicalMetadata(metadata: Record<string, string> | undefined) {
	return JSON.stringify(Object.entries(metadata ?? {}).sort(([a], [b]) => a.localeCompare(b)))
}

/**
 * Immutable raw files for SFTP browsing. Hidden sidecars retain key/generation
 * identity; the mirror manifest still decides which generation is authoritative.
 */
export class ReadableLocalProvider implements MirrorBlobProvider {
	private readonly root: string
	private readonly groupId: number | undefined
	private readonly operations = new Map<string, Promise<unknown>>()

	constructor(root: string, options: { groupId?: number } = {}) {
		this.root = path.resolve(root)
		if (this.root === path.parse(this.root).root)
			throw new Error("Invalid readable storage directory")
		this.groupId = options.groupId ?? process.getgid?.()
		if (this.groupId !== undefined && (!Number.isSafeInteger(this.groupId) || this.groupId < 0))
			throw new Error("Invalid readable storage group")
	}

	private async serial<T>(record: MirrorObjectReference, operation: () => Promise<T>): Promise<T> {
		const id = `${record.generation ?? "legacy"}:${digest(record.key)}`
		const previous = this.operations.get(id) ?? Promise.resolve()
		const next = previous.catch(() => undefined).then(operation)
		this.operations.set(id, next)
		try {
			return await next
		} finally {
			if (this.operations.get(id) === next) this.operations.delete(id)
		}
	}

	private pointer(record: MirrorObjectReference) {
		assertMirrorReference(record)
		return [".qcas", record.generation ?? "legacy", `${digest(record.key)}.json`]
	}

	private async checkDirectory(handle: FileHandle, mode: number, group: boolean) {
		const stat = await handle.stat()
		if (
			!stat.isDirectory() ||
			(process.getuid && stat.uid !== process.getuid()) ||
			(stat.mode & 0o777) !== mode ||
			(group && this.groupId !== undefined && stat.gid !== this.groupId)
		)
			throw new Error("Readable storage directory ownership or permissions are invalid")
	}

	private async initializeDirectory(handle: FileHandle, mode: number, group: boolean) {
		await handle.chmod(mode)
		if (group && this.groupId !== undefined)
			await handle.chown(process.getuid?.() ?? -1, this.groupId)
	}

	private async withRoot<T>(
		create: boolean,
		operation: (directory: string, handle: FileHandle) => Promise<T>
	): Promise<T> {
		const rootParts = this.root.slice(path.parse(this.root).root.length).split(path.sep)
		let handle = await open(path.parse(this.root).root, DIRECTORY_FLAGS)
		let current = path.parse(this.root).root
		try {
			for (let index = 0; index < rootParts.length; index++) {
				const part = rootParts[index]!
				current = path.join(current, part)
				const child = process.platform === "linux" ? `/proc/self/fd/${handle.fd}/${part}` : current
				const last = index === rootParts.length - 1
				let created = false
				if (create && last) {
					try {
						await mkdir(child, { mode: 0o750 })
						created = true
					} catch (error) {
						if (!((error as NodeJS.ErrnoException).code === "EEXIST")) throw error
					}
				}
				if (process.platform !== "linux") {
					const stat = await lstat(child)
					if (stat.isSymbolicLink() || !stat.isDirectory())
						throw new Error("Readable storage directories must not contain symlinks")
				}
				const next = await open(child, DIRECTORY_FLAGS)
				if (created) {
					await this.initializeDirectory(next, 0o750, true)
					await next.sync()
					await handle.sync()
				}
				await handle.close()
				handle = next
			}
			await this.checkDirectory(handle, 0o750, true)
			return await operation(
				process.platform === "linux" ? `/proc/self/fd/${handle.fd}` : this.root,
				handle
			)
		} finally {
			await handle.close()
		}
	}

	private async withDirectory<T>(
		root: string,
		components: string[],
		create: boolean,
		privateDirectory: boolean,
		operation: (directory: string, handle: FileHandle) => Promise<T>
	): Promise<T> {
		// The Linux root is our already-pinned /proc/self/fd/N descriptor path.
		// Its intentional final symlink must be traversed before O_NOFOLLOW is
		// applied to the literal final dot; path.join would normalize it away.
		let handle = await open(process.platform === "linux" ? `${root}/.` : root, DIRECTORY_FLAGS)
		let current = root
		const mode = privateDirectory ? 0o700 : 0o750
		try {
			for (const component of components) {
				if (!component || [".", ".."].includes(component) || /[\\/\u0000]/.test(component))
					throw new Error("Invalid readable storage path")
				current = path.join(current, component)
				const child =
					process.platform === "linux" ? `/proc/self/fd/${handle.fd}/${component}` : current
				let created = false
				if (create) {
					try {
						await mkdir(child, { mode })
						created = true
					} catch (error) {
						if ((error as NodeJS.ErrnoException).code !== "EEXIST") throw error
					}
				}
				if (process.platform !== "linux") {
					const stat = await lstat(child)
					if (stat.isSymbolicLink() || !stat.isDirectory())
						throw new Error("Readable storage directories must not contain symlinks")
				}
				const next = await open(child, DIRECTORY_FLAGS)
				if (created) {
					await this.initializeDirectory(next, mode, !privateDirectory)
					await next.sync()
					await handle.sync()
				}
				await handle.close()
				handle = next
				await this.checkDirectory(handle, mode, !privateDirectory)
			}
			return await operation(
				process.platform === "linux" ? `/proc/self/fd/${handle.fd}` : current,
				handle
			)
		} finally {
			await handle.close()
		}
	}

	private async readFile(filename: string, maximum: number, privateFile: boolean) {
		const handle = await open(filename, READ_FLAGS)
		try {
			const stat = await handle.stat()
			if (
				!stat.isFile() ||
				stat.nlink !== 1 ||
				stat.size > maximum ||
				(process.getuid && stat.uid !== process.getuid()) ||
				(stat.mode & 0o777) !== (privateFile ? 0o600 : 0o640) ||
				(!privateFile && this.groupId !== undefined && stat.gid !== this.groupId)
			)
				throw new Error("Invalid readable stored file")
			const bytes = Buffer.alloc(stat.size)
			let offset = 0
			while (offset < bytes.length) {
				const read = await handle.read(bytes, offset, bytes.length - offset, offset)
				if (!read.bytesRead) throw new Error("Incomplete readable stored file")
				offset += read.bytesRead
			}
			const after = await handle.stat()
			if (after.size !== stat.size || after.mtimeMs !== stat.mtimeMs)
				throw new Error("Readable stored file changed while reading")
			return bytes
		} finally {
			await handle.close()
		}
	}

	private async readMetadata(
		root: string,
		record: MirrorObjectReference
	): Promise<ReadableLocalMetadata> {
		const components = this.pointer(record)
		return this.withDirectory(root, components.slice(0, -1), false, true, async directory => {
			const bytes = await this.readFile(
				path.join(directory, components.at(-1)!),
				MAX_METADATA,
				true
			)
			const metadata = JSON.parse(bytes.toString("utf8")) as ReadableLocalMetadata
			if (
				!metadata ||
				metadata.version !== 1 ||
				metadata.key !== record.key ||
				metadata.generation !== record.generation ||
				typeof metadata.sha256 !== "string" ||
				!HASH.test(metadata.sha256) ||
				!Number.isSafeInteger(metadata.size) ||
				metadata.size < 0 ||
				metadata.size > maxStoredFileBytes(record.key) ||
				typeof metadata.contentType !== "string" ||
				!Object.hasOwn(extensions, metadata.contentType) ||
				!metadataValid(metadata.metadata) ||
				typeof metadata.lastModified !== "string" ||
				!Number.isFinite(Date.parse(metadata.lastModified)) ||
				metadata.payload !== readablePayloadPath(metadata)
			)
				throw new Error("Invalid readable file metadata")
			return metadata
		})
	}

	private async readPayload(
		root: string,
		metadata: ReadableLocalMetadata,
		maximum: number,
		signal: AbortSignal
	) {
		if (metadata.size > maximum) throw new Error("Stored file exceeds the permitted size")
		const components = metadata.payload.split("/")
		const bytes = await this.withDirectory(root, components.slice(0, -1), false, false, directory =>
			this.readFile(
				path.join(directory, components.at(-1)!),
				Math.min(maximum, metadata.size),
				false
			)
		)
		signal.throwIfAborted()
		if (bytes.length !== metadata.size || digest(bytes) !== metadata.sha256)
			throw new Error("Readable file failed its integrity check")
		return bytes
	}

	private async publish(
		directory: string,
		handle: FileHandle,
		filename: string,
		bytes: Buffer,
		privateFile: boolean,
		signal: AbortSignal,
		repair = false
	) {
		const temporary = path.join(directory, `.qcas-write-${randomUUID()}`)
		let file: FileHandle | undefined
		try {
			file = await open(
				temporary,
				constants.O_WRONLY | constants.O_CREAT | constants.O_EXCL | constants.O_NOFOLLOW,
				privateFile ? 0o600 : 0o640
			)
			await file.chmod(privateFile ? 0o600 : 0o640)
			if (!privateFile && this.groupId !== undefined)
				await file.chown(process.getuid?.() ?? -1, this.groupId)
			await file.writeFile(bytes)
			await file.sync()
			await file.close()
			file = undefined
			signal.throwIfAborted()
			if (repair) {
				try {
					const stat = await lstat(path.join(directory, filename))
					if (
						!stat.isFile() ||
						stat.isSymbolicLink() ||
						stat.nlink !== 1 ||
						(process.getuid && stat.uid !== process.getuid()) ||
						(stat.mode & 0o777) !== 0o640 ||
						(this.groupId !== undefined && stat.gid !== this.groupId)
					)
						throw new Error("Unsafe readable file cannot be repaired")
				} catch (error) {
					if (!missing(error)) throw error
				}
				await rename(temporary, path.join(directory, filename))
			} else {
				try {
					await link(temporary, path.join(directory, filename))
				} catch (error) {
					if ((error as NodeJS.ErrnoException).code !== "EEXIST") throw error
					const existing = await this.readFile(
						path.join(directory, filename),
						bytes.length,
						privateFile
					)
					if (!existing.equals(bytes))
						throw new Error("Readable storage generation conflicts with existing content")
				}
				await unlink(temporary)
			}
			await handle.sync()
		} finally {
			await file?.close()
			await unlink(temporary).catch(error => {
				if (!missing(error)) throw error
			})
		}
	}

	private assertObject(record: ReadableLocalObject, bytes: Buffer) {
		assertMirrorReference(record)
		if (
			!HASH.test(record.sha256) ||
			!Number.isSafeInteger(record.size) ||
			bytes.length !== record.size ||
			digest(bytes) !== record.sha256
		)
			throw new Error("Readable storage content failed its integrity check")
		if (
			!metadataValid(record.metadata) ||
			(record.lastModified !== undefined && !Number.isFinite(Date.parse(record.lastModified)))
		)
			throw new Error("Invalid readable file metadata")
		validateUpload(
			{ buffer: bytes, size: bytes.length, mimetype: record.contentType } as Express.Multer.File,
			"supplier-invoices",
			record.contentType === "application/pdf" ? maxStoredFileBytes(record.key) : MAX_UPLOAD_BYTES
		)
		readablePayloadPath(record)
	}

	private sameRecord(existing: ReadableLocalMetadata, record: ReadableLocalObject) {
		if (
			existing.sha256 !== record.sha256 ||
			existing.size !== record.size ||
			existing.contentType !== record.contentType ||
			canonicalMetadata(existing.metadata) !== canonicalMetadata(record.metadata) ||
			(record.lastModified && existing.lastModified !== record.lastModified)
		)
			throw new Error("Readable storage generation conflicts with existing metadata")
	}

	private async write(record: ReadableLocalObject, bytes: Buffer, signal: AbortSignal) {
		signal.throwIfAborted()
		this.assertObject(record, bytes)
		return this.serial(record, () =>
			this.withRoot(true, async root => {
				signal.throwIfAborted()
				try {
					const existing = await this.readMetadata(root, record)
					this.sameRecord(existing, record)
					try {
						await this.readPayload(root, existing, record.size, signal)
					} catch {
						signal.throwIfAborted()
						const payload = existing.payload.split("/")
						await this.withDirectory(root, payload.slice(0, -1), true, false, (directory, handle) =>
							this.publish(directory, handle, payload.at(-1)!, bytes, false, signal, true)
						)
					}
					return
				} catch (error) {
					if (!missing(error)) throw error
				}
				const metadata: ReadableLocalMetadata = {
					...record,
					version: 1,
					lastModified: record.lastModified ?? new Date().toISOString(),
					payload: readablePayloadPath(record),
				}
				const encoded = Buffer.from(JSON.stringify(metadata))
				if (encoded.length > MAX_METADATA) throw new Error("Readable file metadata is too large")
				const payload = metadata.payload.split("/")
				await this.withDirectory(root, payload.slice(0, -1), true, false, (directory, handle) =>
					this.publish(directory, handle, payload.at(-1)!, bytes, false, signal)
				)
				const pointer = this.pointer(record)
				await this.withDirectory(
					root,
					pointer.slice(0, -1),
					true,
					true,
					async (directory, handle) => {
						// Another process may have published the same immutable generation.
						try {
							const existing = await this.readMetadata(root, record)
							this.sameRecord(existing, record)
						} catch (error) {
							if (!missing(error)) throw error
							await this.publish(directory, handle, pointer.at(-1)!, encoded, true, signal)
						}
					}
				)
				signal.throwIfAborted()
			})
		)
	}

	async put(record: MirrorObject, bytes: Buffer, signal: AbortSignal) {
		if (!record.generation) throw new Error("A file generation is required")
		await this.write(record, bytes, signal)
	}

	async importLegacy(
		record: ReadableLocalObject & { generation: null },
		bytes: Buffer,
		signal: AbortSignal
	) {
		if (record.generation !== null) throw new Error("A legacy reference must have no generation")
		await this.write(record, bytes, signal)
	}

	async getMetadata(
		record: MirrorObjectReference,
		signal: AbortSignal
	): Promise<ReadableLocalMetadata> {
		signal.throwIfAborted()
		assertMirrorReference(record)
		try {
			return await this.withRoot(false, root => this.readMetadata(root, record))
		} catch (error) {
			if (missing(error)) throw notFound()
			throw error
		}
	}

	async get(record: MirrorObjectReference, maximum: number, signal: AbortSignal) {
		signal.throwIfAborted()
		assertMirrorReference(record)
		assertReadLimit(maximum)
		try {
			return await this.withRoot(false, async root =>
				this.readPayload(root, await this.readMetadata(root, record), maximum, signal)
			)
		} catch (error) {
			if (missing(error)) throw notFound()
			throw error
		}
	}

	/** Explicit operator verification; never uses a database or changes files. */
	async verifyAll(signal: AbortSignal): Promise<{ fileCount: number }> {
		signal.throwIfAborted()
		return this.withRoot(false, async root => {
			const payloads = new Set<string>()
			const controls = new Set([
				"migration-state.json",
				"migration-report.json",
				"migration-complete.json",
			])
			await this.withDirectory(root, [".qcas"], false, true, async directory => {
				for await (const entry of await opendir(directory)) {
					signal.throwIfAborted()
					if (controls.has(entry.name)) {
						if (!entry.isFile() || entry.isSymbolicLink())
							throw new Error("Invalid readable storage control file")
						await this.readFile(path.join(directory, entry.name), 32 * 1024 * 1024, true)
						continue
					}
					if (!entry.isDirectory() || entry.isSymbolicLink())
						throw new Error("Unknown readable storage metadata entry")
					const generation = entry.name === "legacy" ? null : entry.name
					assertMirrorReference({ key: "verification", generation })
					await this.withDirectory(
						root,
						[".qcas", entry.name],
						false,
						true,
						async generationDirectory => {
							for await (const item of await opendir(generationDirectory)) {
								signal.throwIfAborted()
								if (
									!item.isFile() ||
									item.isSymbolicLink() ||
									!/^[a-f0-9]{64}\.json$/.test(item.name)
								)
									throw new Error("Unknown readable storage sidecar")
								const candidate = JSON.parse(
									(
										await this.readFile(
											path.join(generationDirectory, item.name),
											MAX_METADATA,
											true
										)
									).toString("utf8")
								) as ReadableLocalMetadata
								assertMirrorReference(candidate)
								if (
									candidate.generation !== generation ||
									`${digest(candidate.key)}.json` !== item.name
								)
									throw new Error("Readable storage sidecar identity mismatch")
								const metadata = await this.readMetadata(root, candidate)
								const bytes = await this.readPayload(
									root,
									metadata,
									maxStoredFileBytes(metadata.key),
									signal
								)
								this.assertObject(metadata, bytes)
								if (payloads.has(metadata.payload))
									throw new Error("Duplicate readable storage payload")
								payloads.add(metadata.payload)
							}
						}
					)
				}
			})
			const seen = new Set<string>()
			const inspectRaw = async (components: string[]) =>
				this.withDirectory(root, components, false, false, async directory => {
					for await (const entry of await opendir(directory)) {
						signal.throwIfAborted()
						if (!components.length && entry.name === ".qcas") continue
						const relative = [...components, entry.name].join("/")
						if (entry.isSymbolicLink()) throw new Error("Readable storage contains a symlink")
						if (entry.isDirectory()) {
							await inspectRaw([...components, entry.name])
							continue
						}
						if (!entry.isFile()) throw new Error("Invalid readable storage payload")
						if (
							/^\.qcas-write-[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/.test(
								entry.name
							)
						)
							continue
						if (!payloads.has(relative)) throw new Error("Untracked readable storage payload")
						seen.add(relative)
					}
				})
			await inspectRaw([])
			if (seen.size !== payloads.size)
				throw new Error("Readable storage payload disappeared during verification")
			return { fileCount: payloads.size }
		})
	}

	async delete(record: MirrorObjectReference, signal: AbortSignal) {
		signal.throwIfAborted()
		assertMirrorReference(record)
		await this.serial(record, async () => {
			try {
				await this.withRoot(false, async root => {
					const metadata = await this.readMetadata(root, record)
					const payload = metadata.payload.split("/")
					await this.withDirectory(
						root,
						payload.slice(0, -1),
						false,
						false,
						async (directory, handle) => {
							signal.throwIfAborted()
							try {
								await this.readPayload(root, metadata, metadata.size, signal)
								await unlink(path.join(directory, payload.at(-1)!))
							} catch (error) {
								if (!missing(error)) throw error
							}
							await handle.sync()
						}
					).catch(error => {
						// An operator may already have removed the raw parent folder.
						// Still remove this exact generation's private sidecar below.
						if (!missing(error)) throw error
					})
					const pointer = this.pointer(record)
					await this.withDirectory(
						root,
						pointer.slice(0, -1),
						false,
						true,
						async (directory, handle) => {
							signal.throwIfAborted()
							await unlink(path.join(directory, pointer.at(-1)!)).catch(error => {
								if (!missing(error)) throw error
							})
							await handle.sync()
						}
					)
				})
			} catch (error) {
				if (!missing(error)) throw error
			}
		})
	}
}
