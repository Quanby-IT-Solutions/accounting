import { createHash, randomUUID } from "node:crypto"
import { constants } from "node:fs"
import {
	chmod,
	lstat,
	mkdir,
	open,
	opendir,
	rename,
	unlink,
	type FileHandle,
} from "node:fs/promises"
import path from "node:path"
import { setTimeout as delay } from "node:timers/promises"

import {
	MAX_GENERATED_INVOICE_PDF_BYTES,
	MAX_UPLOAD_BYTES,
	maxStoredFileBytes,
	validateUpload,
} from "../upload/upload-policy"

const MAGIC = Buffer.from("QAFILE1\n")
const PREFIX_BYTES = MAGIC.length + 4
const MAX_HEADER_BYTES = 64 * 1024
const OBJECT_NAME = /^[a-f0-9]{64}\.qafile$/

export interface StoredFileMetadata {
	size: number
	contentType: string
	lastModified: Date
	metadata?: Record<string, string>
}

interface ObjectHeader {
	key: string
	size: number
	contentType: string
	lastModified: string
	metadata?: Record<string, string>
}

/** Logical keys are never paths, including on Windows or after URL decoding. */
export function assertLocalStorageKey(key: string, prefix = false): string {
	if (prefix && key === "") return key
	if (
		typeof key !== "string" ||
		!key.length ||
		key.length > 512 ||
		key.startsWith("/") ||
		/[\\%:?#\u0000-\u001f\u007f]/.test(key) ||
		key
			.split("/")
			.some(
				(part, index, parts) =>
					part === "." || part === ".." || (!part && !(prefix && index === parts.length - 1))
			)
	)
		throw new Error("Invalid storage key")
	return key
}

export function assertReadLimit(maxBytes: number) {
	if (!Number.isSafeInteger(maxBytes) || maxBytes < 0)
		throw new Error("Invalid stored file size limit")
}

function isMissing(error: unknown): boolean {
	return (error as NodeJS.ErrnoException)?.code === "ENOENT"
}

function notFound(): Error {
	return Object.assign(new Error("Stored file not found"), { name: "NotFound" })
}

async function syncDirectory(handle: FileHandle) {
	try {
		await handle.sync()
	} catch (error) {
		// Windows cannot flush a directory handle. File contents are still synced before rename.
		if (process.platform !== "win32" || (error as NodeJS.ErrnoException).code !== "EPERM")
			throw error
	}
}

async function renameStoredFile(temporary: string, destination: string) {
	for (let attempt = 0; ; attempt++) {
		try {
			await rename(temporary, destination)
			return
		} catch (error) {
			// Windows may briefly deny replacement while another reader holds the destination.
			if (
				process.platform !== "win32" ||
				!["EPERM", "EACCES", "EBUSY"].includes((error as NodeJS.ErrnoException).code ?? "") ||
				attempt >= 5
			)
				throw error
			await delay(10 * 2 ** attempt)
		}
	}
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

/**
 * A single envelope holds metadata and content, so rename commits both together.
 * Opaque filenames also keep tenant keys entirely separate from filesystem paths.
 */
export class LocalStorage {
	private readonly root: string
	private ready?: Promise<void>

	constructor(root: string) {
		this.root = path.resolve(root)
		if (this.root === path.parse(this.root).root) throw new Error("Invalid local storage directory")
	}

	private filename(key: string, directory = this.root) {
		assertLocalStorageKey(key)
		return path.join(directory, `${createHash("sha256").update(key).digest("hex")}.qafile`)
	}

	private async checkDirectories(create: boolean) {
		let current = path.parse(this.root).root
		for (const part of this.root.slice(current.length).split(path.sep)) {
			current = path.join(current, part)
			if (create) {
				try {
					await mkdir(current, { mode: 0o700 })
				} catch (error) {
					if ((error as NodeJS.ErrnoException).code !== "EEXIST") throw error
				}
			}
			const stat = await lstat(current)
			if (stat.isSymbolicLink() || !stat.isDirectory())
				throw new Error("Local storage directories must not contain symlinks")
		}
	}

	private async ensureRoot() {
		this.ready ??= (async () => {
			await this.checkDirectories(true)
			await chmod(this.root, 0o700)
		})()
		await this.ready
		await this.checkDirectories(false)
	}

	private async withRoot<T>(
		operation: (directory: string, handle: FileHandle) => Promise<T>
	): Promise<T> {
		const flags = constants.O_RDONLY | constants.O_DIRECTORY | constants.O_NOFOLLOW
		if (process.platform === "linux") {
			// Linux production deployments use a pinned descriptor for every component.
			// No ancestor can be replaced between validation and a filesystem operation.
			let handle = await open(path.parse(this.root).root, flags)
			try {
				for (const part of this.root.slice(path.parse(this.root).root.length).split(path.sep)) {
					const child = `/proc/self/fd/${handle.fd}/${part}`
					try {
						await mkdir(child, { mode: 0o700 })
					} catch (error) {
						if ((error as NodeJS.ErrnoException).code !== "EEXIST") throw error
					}
					let next: FileHandle
					try {
						next = await open(child, flags)
					} catch (error) {
						if (["ELOOP", "ENOTDIR"].includes((error as NodeJS.ErrnoException).code ?? ""))
							throw new Error("Local storage directories must not contain symlinks")
						throw error
					}
					await handle.close()
					handle = next
				}
				await handle.chmod(0o700)
				return await operation(`/proc/self/fd/${handle.fd}`, handle)
			} finally {
				await handle.close()
			}
		}
		// macOS development has no openat API in Node: parents must be service-owned.
		await this.ensureRoot()
		const handle = await open(this.root, flags)
		try {
			const [opened, current] = await Promise.all([handle.stat(), lstat(this.root)])
			if (current.isSymbolicLink() || opened.ino !== current.ino || opened.dev !== current.dev)
				throw new Error("Local storage directory changed while opening")
			return await operation(this.root, handle)
		} finally {
			await handle.close()
		}
	}

	private async readExactly(handle: FileHandle, bytes: number, position: number) {
		const buffer = Buffer.alloc(bytes)
		let offset = 0
		while (offset < bytes) {
			const result = await handle.read(buffer, offset, bytes - offset, position + offset)
			if (!result.bytesRead) throw new Error("Incomplete stored file")
			offset += result.bytesRead
		}
		return buffer
	}

	private async readHeader(handle: FileHandle, expectedKey?: string) {
		const stat = await handle.stat()
		if (
			!stat.isFile() ||
			stat.size < PREFIX_BYTES ||
			stat.size > PREFIX_BYTES + MAX_HEADER_BYTES + MAX_GENERATED_INVOICE_PDF_BYTES
		)
			throw new Error("Invalid stored file")
		const prefix = await this.readExactly(handle, PREFIX_BYTES, 0)
		if (!prefix.subarray(0, MAGIC.length).equals(MAGIC)) throw new Error("Invalid stored file")
		const headerBytes = prefix.readUInt32BE(MAGIC.length)
		if (!headerBytes || headerBytes > MAX_HEADER_BYTES || PREFIX_BYTES + headerBytes > stat.size)
			throw new Error("Invalid stored file metadata")
		const header: ObjectHeader = JSON.parse(
			(await this.readExactly(handle, headerBytes, PREFIX_BYTES)).toString("utf8")
		)
		if (
			!header ||
			typeof header !== "object" ||
			!Number.isSafeInteger(header.size) ||
			header.size < 0 ||
			header.size > MAX_GENERATED_INVOICE_PDF_BYTES ||
			stat.size !== PREFIX_BYTES + headerBytes + header.size ||
			typeof header.contentType !== "string" ||
			!header.contentType.length ||
			header.contentType.length > 255 ||
			/[\r\n]/.test(header.contentType) ||
			typeof header.lastModified !== "string" ||
			!Number.isFinite(Date.parse(header.lastModified)) ||
			!validMetadata(header.metadata)
		)
			throw new Error("Invalid stored file metadata")
		assertLocalStorageKey(header.key)
		if (
			header.size >
			(header.contentType === "application/pdf" ? maxStoredFileBytes(header.key) : MAX_UPLOAD_BYTES)
		)
			throw new Error("Stored file exceeds the permitted size")
		if (expectedKey !== undefined && header.key !== expectedKey)
			throw new Error("Stored file key mismatch")
		return { header, contentOffset: PREFIX_BYTES + headerBytes }
	}

	private async withObject<T>(
		key: string,
		read: (handle: FileHandle, header: ObjectHeader, offset: number) => Promise<T>
	): Promise<T> {
		assertLocalStorageKey(key)
		return this.withRoot(async directory => {
			let handle: FileHandle
			try {
				handle = await open(
					this.filename(key, directory),
					constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK
				)
			} catch (error) {
				if (isMissing(error)) throw notFound()
				throw error
			}
			try {
				const { header, contentOffset } = await this.readHeader(handle, key)
				return await read(handle, header, contentOffset)
			} finally {
				await handle.close()
			}
		})
	}

	async put(buffer: Buffer, key: string, contentType: string, metadata?: Record<string, string>) {
		assertLocalStorageKey(key)
		// The same accepted bytes, MIME checks and size limit as authenticated HTTP uploads.
		validateUpload(
			{ buffer, size: buffer.length, mimetype: contentType } as Express.Multer.File,
			"supplier-invoices",
			contentType === "application/pdf" ? maxStoredFileBytes(key) : MAX_UPLOAD_BYTES
		)
		if (!validMetadata(metadata)) throw new Error("Invalid stored file metadata")
		const header = Buffer.from(
			JSON.stringify({
				key,
				size: buffer.length,
				contentType,
				lastModified: new Date().toISOString(),
				...(metadata !== undefined && { metadata }),
			} satisfies ObjectHeader)
		)
		if (header.length > MAX_HEADER_BYTES) throw new Error("Stored file metadata is too large")
		const prefix = Buffer.alloc(PREFIX_BYTES)
		MAGIC.copy(prefix)
		prefix.writeUInt32BE(header.length, MAGIC.length)
		await this.withRoot(async (directory, directoryHandle) => {
			const temporary = path.join(directory, `.upload-${randomUUID()}`)
			try {
				const handle = await open(
					temporary,
					constants.O_WRONLY | constants.O_CREAT | constants.O_EXCL | constants.O_NOFOLLOW,
					0o600
				)
				try {
					await handle.writeFile(Buffer.concat([prefix, header, buffer]))
					await handle.sync()
				} finally {
					await handle.close()
				}
				if (process.platform !== "linux") await this.checkDirectories(false)
				await renameStoredFile(temporary, this.filename(key, directory))
				await syncDirectory(directoryHandle)
			} finally {
				await unlink(temporary).catch(error => {
					if (!isMissing(error)) throw error
				})
			}
		})
	}

	async getFile(key: string, maxBytes: number): Promise<Buffer> {
		assertReadLimit(maxBytes)
		return this.withObject(key, async (handle, header, offset) => {
			if (header.size > maxBytes) throw new Error("Stored file exceeds the permitted size")
			return this.readExactly(handle, header.size, offset)
		})
	}

	async getFileMetadata(key: string): Promise<StoredFileMetadata> {
		return this.withObject(key, async (_handle, header) => ({
			size: header.size,
			contentType: header.contentType,
			lastModified: new Date(header.lastModified),
			metadata: header.metadata,
		}))
	}

	async fileExists(key: string) {
		try {
			await this.getFileMetadata(key)
			return true
		} catch (error) {
			if (error instanceof Error && error.name === "NotFound") return false
			throw error
		}
	}

	async deleteFile(key: string) {
		assertLocalStorageKey(key)
		await this.withRoot(async (directory, handle) => {
			const filename = this.filename(key, directory)
			try {
				const stat = await lstat(filename)
				if (stat.isSymbolicLink() || !stat.isFile()) throw new Error("Invalid stored file")
				await unlink(filename)
				await syncDirectory(handle)
			} catch (error) {
				if (!isMissing(error)) throw error
			}
		})
	}

	async copyFile(sourceKey: string, destinationKey: string) {
		assertLocalStorageKey(destinationKey)
		const snapshot = await this.withObject(sourceKey, async (handle, header, offset) => {
			const buffer = await this.readExactly(handle, header.size, offset)
			return { buffer, contentType: header.contentType, metadata: header.metadata }
		})
		// Release the source before replacement, including when both logical keys are equal.
		await this.put(snapshot.buffer, destinationKey, snapshot.contentType, snapshot.metadata)
	}

	async listFiles(prefix: string, maxKeys: number) {
		assertLocalStorageKey(prefix, true)
		if (!Number.isSafeInteger(maxKeys) || maxKeys < 1 || maxKeys > 1000)
			throw new Error("Storage listing limit must be between 1 and 1000")
		return this.withRoot(async directory => {
			const keys: string[] = []
			// Iterate one metadata header at a time; neither open descriptors nor results grow unbounded.
			for await (const entry of await opendir(directory)) {
				if (!OBJECT_NAME.test(entry.name)) continue
				if (entry.isSymbolicLink() || !entry.isFile()) throw new Error("Invalid stored file")
				let handle: FileHandle
				try {
					handle = await open(
						path.join(directory, entry.name),
						constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK
					)
				} catch (error) {
					if (isMissing(error)) continue // A concurrent delete is harmless.
					throw error
				}
				try {
					const { header } = await this.readHeader(handle)
					if (path.basename(this.filename(header.key)) !== entry.name)
						throw new Error("Stored file key mismatch")
					if (header.key.startsWith(prefix)) {
						keys.push(header.key)
						keys.sort()
						if (keys.length > maxKeys) keys.pop()
					}
				} finally {
					await handle.close()
				}
			}
			return keys
		})
	}
}
