import { ServiceUnavailableException } from "@nestjs/common"
import { createHash, randomUUID } from "node:crypto"

import type {
	LockedMirrorManifest,
	MirrorGeneration,
	MirrorProvider,
	StorageMirrorManifest,
} from "../storage-mirror/mirror-manifest"
import {
	detectUploadType,
	MAX_UPLOAD_BYTES,
	maxStoredFileBytes,
	validateUpload,
} from "../upload/upload-policy"
import { assertLocalStorageKey, assertReadLimit, type StoredFileMetadata } from "./local-storage"
import {
	generationObject,
	type MirrorBlobProvider,
	type MirrorObjectReference,
} from "./mirror-provider"

const PROVIDERS: MirrorProvider[] = ["local", "cloud"]
type ReadFailure = { provider: MirrorProvider; missingOrCorrupt: boolean }

function definitelyMissing(error: unknown) {
	const failure = error as { name?: string; code?: string; $metadata?: { httpStatusCode?: number } }
	return (
		failure?.name === "NotFound" ||
		failure?.name === "NoSuchKey" ||
		failure?.code === "ENOENT" ||
		failure?.$metadata?.httpStatusCode === 404
	)
}

function notFound() {
	return Object.assign(new Error("Stored file not found"), { name: "NotFound" })
}

function unavailable() {
	return new ServiceUnavailableException(
		"The file could not be saved to either storage location. Please retry."
	)
}

export interface MirrorStorageOptions {
	cloudDestinationFingerprint?: () => string
	/** Read only the legacy object's metadata; the caller still verifies its bytes. */
	legacyCloudMetadata?: (
		key: string,
		signal: AbortSignal
	) => Promise<{
		size: number
		metadata?: Record<string, string>
		lastModified?: Date
	}>
	/** A successful save must include this node's durable local copy. */
	requireLocalCopy?: boolean
	timeoutMs?: number
	retryBaseMs?: number
	now?: () => Date
	warn?: (message: string) => void
}

export type LocalFileBackfillResult = {
	status: "copied" | "verified" | "deleted"
	sha256?: string
	size?: number
	generation?: string
}

/** Logical references change only after an immutable copy has actually committed. */
export class MirrorStorage {
	private readonly timeoutMs: number
	private readonly retryBaseMs: number
	private readonly now: () => Date
	private repairRunning = false

	constructor(
		private readonly manifest: StorageMirrorManifest,
		private readonly providers: Record<MirrorProvider, MirrorBlobProvider>,
		private readonly options: MirrorStorageOptions = {}
	) {
		this.timeoutMs = options.timeoutMs ?? 5000
		this.retryBaseMs = options.retryBaseMs ?? 30_000
		this.now = options.now ?? (() => new Date())
		if (!Number.isInteger(this.timeoutMs) || this.timeoutMs < 10 || this.timeoutMs > 30_000)
			throw new Error("Invalid file storage timeout")
	}

	private async bounded<T>(operation: (signal: AbortSignal) => Promise<T>): Promise<T> {
		const controller = new AbortController()
		let timer: ReturnType<typeof setTimeout> | undefined
		try {
			return await Promise.race([
				Promise.resolve().then(() => operation(controller.signal)),
				new Promise<never>((_resolve, reject) => {
					timer = setTimeout(() => {
						controller.abort()
						reject(new Error("Storage request timed out"))
					}, this.timeoutMs)
				}),
			])
		} finally {
			if (timer) clearTimeout(timer)
		}
	}

	private providerCall<T>(
		provider: MirrorProvider,
		operation: (signal: AbortSignal) => Promise<T>,
		store?: LockedMirrorManifest
	): Promise<T> {
		return this.bounded(async signal => {
			if (provider === "cloud") {
				const fingerprint = this.options.cloudDestinationFingerprint?.()
				if (!fingerprint) throw new Error("The cloud mirror destination is not configured")
				await (store ?? this.manifest).assertCloudDestination(fingerprint)
			}
			signal.throwIfAborted()
			return operation(signal)
		})
	}

	async put(bytes: Buffer, key: string, contentType: string, metadata?: Record<string, string>) {
		assertLocalStorageKey(key)
		validateUpload(
			{ buffer: bytes, size: bytes.length, mimetype: contentType } as Express.Multer.File,
			"supplier-invoices",
			contentType === "application/pdf" ? maxStoredFileBytes(key) : MAX_UPLOAD_BYTES
		)
		return this.manifest.withKeyLock(key, store =>
			this.publishPut(store, bytes, key, contentType, metadata)
		)
	}

	private async publishPut(
		store: LockedMirrorManifest,
		bytes: Buffer,
		key: string,
		contentType: string,
		metadata?: Record<string, string>,
		requireLocalCopy = this.options.requireLocalCopy === true,
		beforePublish?: (record: MirrorGeneration) => Promise<void>
	) {
		const record = await store.begin({
			generation: randomUUID(),
			operation: "put",
			size: bytes.length,
			sha256: createHash("sha256").update(bytes).digest("hex"),
			contentType,
			metadata,
			companyId:
				/^(?:companies|invoices|documents)\/([a-zA-Z0-9_-]{1,100})\//.exec(key)?.[1] ?? null,
		})
		const object = generationObject(record)
		const results = await Promise.allSettled(
			PROVIDERS.map(provider =>
				this.providerCall(
					provider,
					signal => this.providers[provider].put(object, bytes, signal),
					store
				)
			)
		)
		let saved = 0
		for (let index = 0; index < results.length; index++) {
			if (results[index]!.status !== "fulfilled") continue
			await store.acknowledge(record.generation, PROVIDERS[index]!)
			saved++
		}
		if (!saved || (requireLocalCopy && results[0]!.status !== "fulfilled")) {
			await store.abandon(record.generation)
			if (saved && requireLocalCopy)
				throw new ServiceUnavailableException(
					"The file could not be saved to local storage. Please retry."
				)
			throw unavailable()
		}
		if (beforePublish) {
			try {
				await beforePublish(record)
			} catch (error) {
				await store.abandon(record.generation)
				throw error
			}
		}
		if (saved !== PROVIDERS.length)
			this.options.warn?.("File saved with one storage copy pending repair")
		return store.publish(record.generation)
	}

	private assertBackfillBytes(bytes: Buffer, sha256: string, size = bytes.length) {
		if (bytes.length !== size || createHash("sha256").update(bytes).digest("hex") !== sha256)
			throw new Error("The local copy does not match the expected file content")
	}

	private async legacyCloudEvidence(key: string, size: number, store: LockedMirrorManifest) {
		if (!this.options.legacyCloudMetadata) return undefined
		const source = await this.providerCall(
			"cloud",
			signal => this.options.legacyCloudMetadata!(key, signal),
			store
		)
		const metadata = source.metadata === undefined ? {} : source.metadata
		if (
			source.size !== size ||
			!Number.isSafeInteger(source.size) ||
			!metadata ||
			typeof metadata !== "object" ||
			Array.isArray(metadata) ||
			Object.keys(metadata).length > 100 ||
			Object.entries(metadata).some(
				([name, value]) => name.length > 1024 || typeof value !== "string" || value.length > 8192
			) ||
			Buffer.byteLength(JSON.stringify(metadata)) > 65_536 ||
			(source.lastModified !== undefined &&
				(!(source.lastModified instanceof Date) || !Number.isFinite(source.lastModified.getTime())))
		)
			throw new Error("Legacy cloud metadata does not match the source file")
		return {
			metadata: { ...metadata },
			lastModified: source.lastModified?.toISOString(),
			fingerprint: JSON.stringify({
				size,
				metadata: Object.entries(metadata).sort(([first], [second]) => first.localeCompare(second)),
				lastModified: source.lastModified?.toISOString(),
			}),
		}
	}

	/** Operator-only backfill: never overwrite a current version or revive a tombstone. */
	async ensureLocalCopy(key: string, expectedSha256?: string): Promise<LocalFileBackfillResult> {
		assertLocalStorageKey(key)
		if (expectedSha256 !== undefined && !/^[a-f0-9]{64}$/.test(expectedSha256))
			throw new Error("Invalid expected file checksum")
		return this.manifest.withKeyLock(key, async store => {
			const current = await store.current()
			if (current?.operation === "delete") return { status: "deleted" }
			const maximum = maxStoredFileBytes(key)
			if (current) {
				if (!current.sha256 || (expectedSha256 && current.sha256 !== expectedSha256))
					throw new Error("The current file differs from the expected file content")
				if (current.size > maximum) throw new Error("Stored file exceeds the permitted size")
				const evidence = {
					sha256: current.sha256,
					size: current.size,
					generation: current.generation,
				}
				let localVerified = false
				try {
					const bytes = await this.providerCall("local", signal =>
						this.providers.local.get(current, maximum, signal)
					)
					this.assertBackfillBytes(bytes, current.sha256, current.size)
					localVerified = true
				} catch {
					// The published immutable cloud generation is the only repair source.
					// A legacy object can contain an older version of the same logical key.
				}
				if (localVerified) {
					if (!current.localAvailable) await store.acknowledge(current.generation, "local")
					return { status: "verified", ...evidence }
				}
				if (current.localAvailable) await store.markUnavailable(current.generation, "local")
				const bytes = await this.providerCall(
					"cloud",
					signal => this.providers.cloud.get(current, maximum, signal),
					store
				)
				this.assertBackfillBytes(bytes, current.sha256, current.size)
				await this.providerCall("local", signal =>
					this.providers.local.put(generationObject(current), bytes, signal)
				)
				const localBytes = await this.providerCall("local", signal =>
					this.providers.local.get(current, maximum, signal)
				)
				this.assertBackfillBytes(localBytes, current.sha256, current.size)
				await store.acknowledge(current.generation, "local")
				return { status: "copied", ...evidence }
			}

			const reference: MirrorObjectReference = { key, generation: null }
			let source: MirrorProvider = "cloud"
			let bytes: Buffer
			try {
				bytes = await this.providerCall(
					"cloud",
					signal => this.providers.cloud.get(reference, maximum, signal),
					store
				)
			} catch (error) {
				// A network/configuration failure is not proof the authoritative legacy
				// object is absent. Do not import a potentially stale local file then.
				if (!definitelyMissing(error)) throw error
				source = "local"
				bytes = await this.providerCall("local", signal =>
					this.providers.local.get(reference, maximum, signal)
				)
			}
			const sha256 = createHash("sha256").update(bytes).digest("hex")
			if (expectedSha256 && expectedSha256 !== sha256)
				throw new Error("The legacy file differs from the expected file content")
			const type = detectUploadType(bytes)
			if (!type) throw new Error("Stored file type is not supported for local backfill")
			validateUpload(
				{ buffer: bytes, size: bytes.length, mimetype: type.mime } as Express.Multer.File,
				"supplier-invoices",
				type.mime === "application/pdf" ? maximum : MAX_UPLOAD_BYTES
			)
			const sourceMetadata =
				source === "cloud" ? await this.legacyCloudEvidence(key, bytes.length, store) : undefined
			const metadata = sourceMetadata?.metadata
			if (
				metadata &&
				sourceMetadata.lastModified &&
				Object.keys(metadata).length < 100 &&
				!Object.hasOwn(metadata, "qcas-legacy-last-modified")
			) {
				const provenance = { ...metadata, "qcas-legacy-last-modified": sourceMetadata.lastModified }
				if (Buffer.byteLength(JSON.stringify(provenance)) <= 65_536)
					metadata["qcas-legacy-last-modified"] = sourceMetadata.lastModified
			}
			const record = await this.publishPut(
				store,
				bytes,
				key,
				type.mime,
				metadata,
				true,
				async staged => {
					const local = await this.providerCall("local", signal =>
						this.providers.local.get({ key, generation: staged.generation }, maximum, signal)
					)
					this.assertBackfillBytes(local, sha256, bytes.length)
					const unchanged = await this.providerCall(
						source,
						signal => this.providers[source].get(reference, maximum, signal),
						store
					)
					this.assertBackfillBytes(unchanged, sha256, bytes.length)
					if (sourceMetadata) {
						const finalMetadata = await this.legacyCloudEvidence(key, bytes.length, store)
						if (finalMetadata?.fingerprint !== sourceMetadata.fingerprint)
							throw new Error("Legacy cloud metadata changed during local backfill")
					}
				}
			)
			return { status: "copied", sha256, size: bytes.length, generation: record.generation }
		})
	}

	private async verifiedRead(
		record: MirrorGeneration,
		maxBytes: number,
		failed: ReadFailure[] = [],
		respectBackoff = false,
		store?: LockedMirrorManifest
	) {
		if (record.operation !== "put") throw notFound()
		if (record.size > maxBytes) throw new Error("Stored file exceeds the permitted size")
		const ordered = [...PROVIDERS].sort(
			(a, b) =>
				Number(record[b === "local" ? "localAvailable" : "cloudAvailable"]) -
				Number(record[a === "local" ? "localAvailable" : "cloudAvailable"])
		)
		for (const provider of ordered) {
			if (
				respectBackoff &&
				record[provider === "local" ? "localNextRetryAt" : "cloudNextRetryAt"].getTime() >
					this.now().getTime()
			)
				continue
			let corrupt = false
			try {
				const bytes = await this.providerCall(
					provider,
					signal => this.providers[provider].get(record, maxBytes, signal),
					store
				)
				if (
					bytes.length !== record.size ||
					createHash("sha256").update(bytes).digest("hex") !== record.sha256
				) {
					corrupt = true
					throw new Error("Storage mirror content failed its integrity check")
				}
				return bytes
			} catch (error) {
				// The other independent copy may still be available and valid.
				failed.push({ provider, missingOrCorrupt: corrupt || definitelyMissing(error) })
			}
		}
		throw new ServiceUnavailableException(
			"The saved file is temporarily unavailable from both storage locations."
		)
	}

	private async legacyRead(key: string, maxBytes: number) {
		const reference: MirrorObjectReference = { key, generation: null }
		let missing = 0
		for (const provider of PROVIDERS) {
			try {
				return await this.providerCall(provider, signal =>
					this.providers[provider].get(reference, maxBytes, signal)
				)
			} catch (error) {
				const failure = error as {
					name?: string
					code?: string
					$metadata?: { httpStatusCode?: number }
				}
				if (
					failure?.name === "NotFound" ||
					failure?.name === "NoSuchKey" ||
					failure?.code === "ENOENT" ||
					failure?.$metadata?.httpStatusCode === 404
				)
					missing++
			}
		}
		if (missing === PROVIDERS.length) throw notFound()
		throw new ServiceUnavailableException(
			"The saved file is temporarily unavailable from both storage locations."
		)
	}

	async getFile(key: string, maxBytes: number) {
		assertLocalStorageKey(key)
		assertReadLimit(maxBytes)
		const record = await this.manifest.current(key)
		if (record?.operation === "delete") throw notFound()
		if (!record) return this.legacyRead(key, maxBytes)
		const failed: ReadFailure[] = []
		try {
			return await this.verifiedRead(record, maxBytes, failed)
		} finally {
			if (failed.length) {
				try {
					await this.manifest.withKeyLock(key, async store => {
						const current = await store.current()
						if (!current || current.generation !== record.generation) return
						for (const { provider, missingOrCorrupt } of failed) {
							if (provider === "cloud" && !missingOrCorrupt) {
								if (current.cloudNextRetryAt.getTime() <= this.now().getTime())
									await store.markCloudUnreachable(
										record.generation,
										this.retryAfter(current, "cloud")
									)
								continue
							}
							if (current[provider === "local" ? "localAvailable" : "cloudAvailable"])
								await store.markUnavailable(record.generation, provider)
						}
					})
				} catch {
					this.options.warn?.("File copy repair could not be queued; a later read will retry")
				}
			}
		}
	}

	private retryAfter(record: MirrorGeneration, provider: MirrorProvider) {
		const attempts = record[provider === "local" ? "localAttempts" : "cloudAttempts"]
		return new Date(
			this.now().getTime() + Math.min(3_600_000, this.retryBaseMs * 2 ** Math.min(attempts, 7))
		)
	}

	async getFileMetadata(key: string): Promise<StoredFileMetadata> {
		assertLocalStorageKey(key)
		const record = await this.manifest.current(key)
		if (record?.operation === "delete") throw notFound()
		if (record)
			return {
				size: record.size,
				contentType: record.contentType!,
				metadata: record.metadata,
				lastModified: record.createdAt,
			}
		const bytes = await this.legacyRead(key, maxStoredFileBytes(key))
		const type = detectUploadType(bytes)
		if (!type) throw new Error("Stored file type is not supported")
		return { size: bytes.length, contentType: type.mime, lastModified: new Date(0) }
	}

	async fileExists(key: string) {
		try {
			await this.getFile(key, maxStoredFileBytes(key))
			return true
		} catch (error) {
			if ((error as Error)?.name === "NotFound") return false
			throw error
		}
	}

	async listFiles(prefix: string, maxKeys: number) {
		assertLocalStorageKey(prefix, true)
		if (!Number.isSafeInteger(maxKeys) || maxKeys < 1 || maxKeys > 1000)
			throw new Error("Invalid file storage listing limit")
		return (await this.manifest.listCurrent(prefix, maxKeys)).map(record => record.key)
	}

	async deleteFile(key: string) {
		assertLocalStorageKey(key)
		await this.manifest.withKeyLock(key, async store => {
			const current = await store.current()
			if (current?.operation === "delete") return
			const record = await store.begin({
				generation: randomUUID(),
				operation: "delete",
				size: 0,
				sourceGeneration: current?.generation ?? null,
				companyId: current?.companyId,
			})
			// Logical deletion must commit first. If publication fails, every
			// physical copy stays intact and the previous pointer remains usable.
			await store.publish(record.generation)
			const reference = { key, generation: record.sourceGeneration }
			const results = await Promise.allSettled(
				PROVIDERS.map(provider =>
					this.providerCall(
						provider,
						signal => this.providers[provider].delete(reference, signal),
						store
					)
				)
			)
			let pending = false
			for (let index = 0; index < results.length; index++) {
				const provider = PROVIDERS[index]!
				try {
					if (results[index]!.status === "fulfilled")
						await store.acknowledge(record.generation, provider)
					else {
						pending = true
						await store.markRepairFailure(
							record.generation,
							provider,
							new Date(this.now().getTime() + this.retryBaseMs)
						)
					}
				} catch {
					// The tombstone already committed. Leave its durable cleanup
					// job pending rather than report an already completed delete
					// as failed because cleanup bookkeeping is unavailable.
					pending = true
				}
			}
			if (pending) this.options.warn?.("File deleted; physical storage cleanup is pending repair")
		})
	}

	async copyFile(sourceKey: string, destinationKey: string) {
		assertLocalStorageKey(sourceKey)
		const source = await this.manifest.current(sourceKey)
		if (source?.operation === "delete") throw notFound()
		const bytes = source
			? await this.verifiedRead(source, maxStoredFileBytes(sourceKey))
			: await this.legacyRead(sourceKey, maxStoredFileBytes(sourceKey))
		const contentType = source?.contentType ?? detectUploadType(bytes)?.mime
		if (!contentType) throw new Error("Stored file type is not supported")
		await this.put(bytes, destinationKey, contentType, source?.metadata)
	}

	async repairBatch(maxKeys = 10) {
		if (this.repairRunning) return
		this.repairRunning = true
		try {
			for (const candidate of await this.manifest.dueRepairs(maxKeys)) {
				try {
					await this.manifest.withKeyLock(candidate.key, async store => {
						const record = await store.current()
						if (!record || record.generation !== candidate.generation) return
						let bytes: Buffer | undefined
						if (record.operation === "put") {
							const failed: ReadFailure[] = []
							try {
								bytes = await this.verifiedRead(
									record,
									maxStoredFileBytes(record.key),
									failed,
									true,
									store
								)
							} catch {
								/* Retain the durable job until a source becomes available. */
							}
							for (const { provider, missingOrCorrupt } of failed) {
								if (provider === "cloud" && !missingOrCorrupt) {
									const retryAt = this.retryAfter(record, "cloud")
									await store.markCloudUnreachable(record.generation, retryAt)
									record.cloudNextRetryAt = retryAt
									continue
								}
								const available = provider === "local" ? "localAvailable" : "cloudAvailable"
								if (!record[available]) continue
								await store.markUnavailable(record.generation, provider)
								record[available] = false
								record[provider === "local" ? "localNextRetryAt" : "cloudNextRetryAt"] = this.now()
							}
						}
						for (const provider of PROVIDERS) {
							if (record[provider === "local" ? "localAvailable" : "cloudAvailable"]) continue
							if (
								record[provider === "local" ? "localNextRetryAt" : "cloudNextRetryAt"].getTime() >
								this.now().getTime()
							)
								continue
							try {
								if (record.operation === "put") {
									if (!bytes) throw new Error("No verified repair source")
									await this.providerCall(
										provider,
										signal =>
											this.providers[provider].put(generationObject(record), bytes!, signal),
										store
									)
								} else {
									await this.providerCall(
										provider,
										signal =>
											this.providers[provider].delete(
												{ key: record.key, generation: record.sourceGeneration },
												signal
											),
										store
									)
								}
								await store.acknowledge(record.generation, provider)
							} catch {
								await store.markRepairFailure(
									record.generation,
									provider,
									this.retryAfter(record, provider)
								)
							}
						}
					})
				} catch {
					this.options.warn?.("File storage repair deferred; retry will continue")
				}
			}
		} finally {
			this.repairRunning = false
		}
	}
}
