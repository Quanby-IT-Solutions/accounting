import { createHash } from "node:crypto"

import type {
	LockedMirrorManifest,
	MirrorGeneration,
	MirrorIntentInput,
	StorageMirrorManifest,
} from "../storage-mirror/mirror-manifest"
import type { MirrorBlobProvider, MirrorObject, MirrorObjectReference } from "./mirror-provider"
import { MirrorStorage, type MirrorStorageOptions } from "./mirror-storage"

const key = "companies/company-a/profile/11111111-1111-4111-8111-111111111111.png"
const png = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10, 1])
const clone = (record: MirrorGeneration | undefined) =>
	record ? { ...record, metadata: { ...record.metadata } } : null

class Manifest implements StorageMirrorManifest {
	readonly records = new Map<string, MirrorGeneration>()
	readonly pointers = new Map<string, string>()
	readonly locks = new Set<string>()
	events: string[] = []
	failPublish = false
	failCleanupAck = false
	cloudFingerprint?: string
	async assertCloudDestination(fingerprint: string) {
		if (this.cloudFingerprint && this.cloudFingerprint !== fingerprint)
			throw new Error("Cloud destination mismatch")
		this.cloudFingerprint = fingerprint
	}
	async current(key: string) {
		return clone(this.records.get(this.pointers.get(key) ?? ""))
	}
	async listCurrent(prefix: string, maxKeys: number) {
		return [...this.pointers.keys()]
			.sort()
			.map(key => this.records.get(this.pointers.get(key)!)!)
			.filter(row => row.operation === "put" && row.key.startsWith(prefix))
			.slice(0, maxKeys)
			.map(row => clone(row)!)
	}
	async dueRepairs(limit: number) {
		return [...this.records.values()]
			.filter(
				row =>
					row.status === "published" &&
					this.pointers.get(row.key) === row.generation &&
					(!row.localAvailable || !row.cloudAvailable)
			)
			.slice(0, limit)
			.map(row => clone(row)!)
	}
	async withKeyLock<T>(key: string, callback: (store: LockedMirrorManifest) => Promise<T>) {
		if (this.locks.has(key)) throw new Error("busy")
		this.locks.add(key)
		const update = (generation: string) => {
			const record = this.records.get(generation)!
			if (record.key !== key) throw new Error("foreign key")
			return record
		}
		try {
			return await callback({
				assertCloudDestination: fingerprint => this.assertCloudDestination(fingerprint),
				current: () => this.current(key),
				begin: async (input: MirrorIntentInput) => {
					this.events.push("intent")
					const now = new Date()
					const record: MirrorGeneration = {
						key,
						generation: input.generation,
						operation: input.operation,
						sourceGeneration: input.sourceGeneration ?? null,
						sha256: input.sha256 ?? null,
						size: input.size,
						contentType: input.contentType ?? null,
						metadata: input.metadata ?? {},
						companyId: input.companyId ?? null,
						status: "staging",
						localAvailable: false,
						cloudAvailable: false,
						localAttempts: 0,
						cloudAttempts: 0,
						localNextRetryAt: now,
						cloudNextRetryAt: now,
						createdAt: now,
						updatedAt: now,
					}
					this.records.set(record.generation, record)
					return clone(record)!
				},
				acknowledge: async (generation, provider) => {
					if (this.failCleanupAck && update(generation).operation === "delete")
						throw new Error("cleanup acknowledgement unavailable")
					this.events.push(`ack:${provider}`)
					update(generation)[provider === "local" ? "localAvailable" : "cloudAvailable"] = true
				},
				publish: async generation => {
					if (this.failPublish) throw new Error("database publication unavailable")
					const record = update(generation)
					if (record.operation === "put" && !record.localAvailable && !record.cloudAvailable)
						throw new Error("no copy")
					record.status = "published"
					this.pointers.set(key, generation)
					this.events.push("publish")
					return clone(record)!
				},
				abandon: async generation => {
					update(generation).status = "abandoned"
					this.events.push("abandon")
				},
				markRepairFailure: async (generation, provider, retryAfter) => {
					const record = update(generation)
					record[provider === "local" ? "localAttempts" : "cloudAttempts"]++
					record[provider === "local" ? "localNextRetryAt" : "cloudNextRetryAt"] = retryAfter
				},
				markCloudUnreachable: async (generation, retryAfter) => {
					const record = update(generation)
					record.cloudAttempts++
					record.cloudNextRetryAt = retryAfter
				},
				markUnavailable: async (generation, provider) => {
					if (this.pointers.get(key) !== generation) throw new Error("stale")
					update(generation)[provider === "local" ? "localAvailable" : "cloudAvailable"] = false
					update(generation)[provider === "local" ? "localNextRetryAt" : "cloudNextRetryAt"] =
						new Date()
				},
			})
		} finally {
			this.locks.delete(key)
		}
	}
}

class Provider implements MirrorBlobProvider {
	readonly bytes = new Map<string, Buffer>()
	failWrite = false
	failRead = false
	failDelete = false
	puts: MirrorObject[] = []
	gets: MirrorObjectReference[] = []
	deletes: MirrorObjectReference[] = []
	private physical(reference: MirrorObjectReference) {
		return `${reference.generation ?? "legacy"}/${reference.key}`
	}
	async put(record: MirrorObject, bytes: Buffer, signal: AbortSignal) {
		signal.throwIfAborted()
		this.puts.push(record)
		if (this.failWrite) throw new Error("offline")
		this.bytes.set(this.physical(record), Buffer.from(bytes))
	}
	async get(record: MirrorObjectReference, maxBytes: number, signal: AbortSignal) {
		signal.throwIfAborted()
		this.gets.push(record)
		if (this.failRead) throw new Error("offline")
		const bytes = this.bytes.get(this.physical(record))
		if (!bytes) throw Object.assign(new Error("missing"), { name: "NotFound" })
		if (bytes.length > maxBytes) throw new Error("large")
		return Buffer.from(bytes)
	}
	async delete(record: MirrorObjectReference, signal: AbortSignal) {
		signal.throwIfAborted()
		this.deletes.push(record)
		if (this.failDelete) throw new Error("offline")
		this.bytes.delete(this.physical(record))
	}
}
function setup(options: MirrorStorageOptions = {}) {
	const manifest = new Manifest(),
		local = new Provider(),
		cloud = new Provider()
	const storage = new MirrorStorage(
		manifest,
		{ local, cloud },
		{
			timeoutMs: 30,
			retryBaseMs: 100,
			cloudDestinationFingerprint: () => "a".repeat(64),
			...options,
		}
	)
	return { manifest, local, cloud, storage }
}

describe("durable mirrored file operations", () => {
	it("requires a local acknowledgement before publishing when explicitly configured", async () => {
		const f = setup({ requireLocalCopy: true })
		f.local.failWrite = true
		await expect(f.storage.put(png, key, "image/png")).rejects.toThrow("local storage")
		expect(f.cloud.puts).toHaveLength(1)
		expect(await f.manifest.current(key)).toBeNull()
		expect([...f.manifest.records.values()][0]!.status).toBe("abandoned")
		expect(await f.manifest.dueRepairs(10)).toEqual([])
	})
	it("retains an existing version when a required local replacement fails", async () => {
		const f = setup({ requireLocalCopy: true })
		const previous = await f.storage.put(png, key, "image/png")
		f.local.failWrite = true
		await expect(
			f.storage.put(Buffer.concat([png, Buffer.from("new")]), key, "image/png")
		).rejects.toMatchObject({ status: 503 })
		expect((await f.manifest.current(key))!.generation).toBe(previous.generation)
		expect(await f.storage.getFile(key, 100)).toEqual(png)
	})
	it("still publishes a required local copy when S3 is unavailable and queues cloud repair", async () => {
		const f = setup({ requireLocalCopy: true })
		f.cloud.failWrite = true
		expect(await f.storage.put(png, key, "image/png")).toMatchObject({
			localAvailable: true,
			cloudAvailable: false,
		})
		expect(await f.manifest.dueRepairs(10)).toHaveLength(1)
	})
	it("does not publish a required local write which acknowledges only after its timeout", async () => {
		const f = setup({ requireLocalCopy: true })
		let finish: (() => void) | undefined
		jest.spyOn(f.local, "put").mockImplementationOnce(
			async (record, bytes) =>
				new Promise<void>(resolve => {
					finish = () => {
						f.local.bytes.set(`${record.generation}/${record.key}`, Buffer.from(bytes))
						resolve()
					}
				})
		)
		await expect(f.storage.put(png, key, "image/png")).rejects.toThrow("local storage")
		finish!()
		await Promise.resolve()
		expect(await f.manifest.current(key)).toBeNull()
		expect(await f.manifest.dueRepairs(10)).toEqual([])
	})
	it.each(["local", "cloud"] as const)(
		"succeeds when %s is unavailable and repairs after restart",
		async failed => {
			const f = setup()
			f[failed].failWrite = true
			const record = await f.storage.put(png, key, "image/png", { originalName: "logo.png" })
			expect(record[failed === "local" ? "localAvailable" : "cloudAvailable"]).toBe(false)
			expect(f.manifest.events[0]).toBe("intent")
			expect(f.manifest.events.at(-1)).toBe("publish")
			expect(await f.storage.getFile(key, 100)).toEqual(png)
			f[failed].failWrite = false
			const restarted = new MirrorStorage(
				f.manifest,
				{ local: f.local, cloud: f.cloud },
				{ timeoutMs: 30, cloudDestinationFingerprint: () => "a".repeat(64) }
			)
			await restarted.repairBatch()
			expect(await f.manifest.current(key)).toMatchObject({
				localAvailable: true,
				cloudAvailable: true,
			})
			expect(f.local.puts[0]!.generation).toBe(f.cloud.puts[0]!.generation)
		}
	)
	it("never publishes either-store failure or repairs an abandoned intent", async () => {
		const f = setup()
		f.local.failWrite = true
		f.cloud.failWrite = true
		await expect(f.storage.put(png, key, "image/png")).rejects.toMatchObject({ status: 503 })
		expect(await f.manifest.current(key)).toBeNull()
		expect([...f.manifest.records.values()][0]!.status).toBe("abandoned")
		expect(await f.manifest.dueRepairs(10)).toEqual([])
	})
	it("retains the previous published generation if an overwrite fails on both sides", async () => {
		const f = setup()
		const before = await f.storage.put(png, key, "image/png")
		f.local.failWrite = true
		f.cloud.failWrite = true
		await expect(
			f.storage.put(Buffer.concat([png, Buffer.from("new")]), key, "image/png")
		).rejects.toThrow()
		expect((await f.manifest.current(key))!.generation).toBe(before.generation)
		expect(await f.storage.getFile(key, 100)).toEqual(png)
	})
	it("fails before any write when a durable intent cannot be created", async () => {
		const f = setup()
		jest.spyOn(f.manifest, "withKeyLock").mockRejectedValue(new Error("database unavailable"))
		await expect(f.storage.put(png, key, "image/png")).rejects.toThrow("database unavailable")
		expect(f.local.puts).toEqual([])
		expect(f.cloud.puts).toEqual([])
	})
	it("bounds an unresponsive provider and cancels its request while the other copy succeeds", async () => {
		const f = setup()
		let signal: AbortSignal | undefined
		jest.spyOn(f.cloud, "put").mockImplementation(async (_record, _bytes, requestSignal) => {
			signal = requestSignal
			return new Promise(() => {})
		})
		const saved = await f.storage.put(png, key, "image/png")
		expect(saved.localAvailable).toBe(true)
		expect(saved.cloudAvailable).toBe(false)
		expect(signal?.aborted).toBe(true)
	})
	it("falls back from corrupt bytes and queues a previously acknowledged missing copy", async () => {
		const f = setup()
		const record = await f.storage.put(png, key, "image/png")
		f.local.bytes.set(`${record.generation}/${key}`, Buffer.from("corrupt"))
		expect(await f.storage.getFile(key, 100)).toEqual(png)
		expect((await f.manifest.current(key))!.localAvailable).toBe(false)
		await f.storage.repairBatch()
		expect((await f.manifest.current(key))!.localAvailable).toBe(true)
		expect(await f.storage.getFile(key, 100)).toEqual(png)
	})
	it("does not fabricate bytes when both published copies are unavailable", async () => {
		const f = setup()
		await f.storage.put(png, key, "image/png")
		f.local.failRead = true
		f.cloud.failRead = true
		await expect(f.storage.getFile(key, 100)).rejects.toMatchObject({ status: 503 })
	})
	it("checks the caller's maximum size before reading either store", async () => {
		const f = setup()
		await f.storage.put(png, key, "image/png")
		await expect(f.storage.getFile(key, 1)).rejects.toThrow("size")
		expect(f.local.gets).toEqual([])
		expect(f.cloud.gets).toEqual([])
	})
	it("tombstones a successful one-side deletion and never falls back to stale bytes", async () => {
		const f = setup()
		const put = await f.storage.put(png, key, "image/png")
		f.cloud.failDelete = true
		await f.storage.deleteFile(key)
		expect(await f.manifest.current(key)).toMatchObject({
			operation: "delete",
			sourceGeneration: put.generation,
			localAvailable: true,
			cloudAvailable: false,
		})
		const reads = f.cloud.gets.length
		await expect(f.storage.getFile(key, 100)).rejects.toMatchObject({ name: "NotFound" })
		expect(f.cloud.gets.length).toBe(reads)
		f.cloud.failDelete = false
		f.manifest.records.get(f.manifest.pointers.get(key)!)!.cloudNextRetryAt = new Date(0)
		await f.storage.repairBatch()
		expect(f.cloud.bytes.size).toBe(0)
		expect(await f.storage.fileExists(key)).toBe(false)
	})
	it("commits logical deletion even when both physical cleanup attempts fail", async () => {
		const f = setup()
		await f.storage.put(png, key, "image/png")
		f.local.failDelete = true
		f.cloud.failDelete = true
		await expect(f.storage.deleteFile(key)).resolves.toBeUndefined()
		expect(await f.manifest.current(key)).toMatchObject({
			operation: "delete",
			localAvailable: false,
			cloudAvailable: false,
			localAttempts: 1,
			cloudAttempts: 1,
		})
		expect(f.local.bytes.size).toBe(1)
		expect(f.cloud.bytes.size).toBe(1)
		await expect(f.storage.getFile(key, 100)).rejects.toMatchObject({ name: "NotFound" })
		f.local.failDelete = false
		f.cloud.failDelete = false
		f.manifest.records.get(f.manifest.pointers.get(key)!)!.localNextRetryAt = new Date(0)
		f.manifest.records.get(f.manifest.pointers.get(key)!)!.cloudNextRetryAt = new Date(0)
		await f.storage.repairBatch()
		expect(f.local.bytes.size).toBe(0)
		expect(f.cloud.bytes.size).toBe(0)
	})

	it("never repairs a stale job over a newer published generation", async () => {
		const f = setup()
		f.cloud.failWrite = true
		const old = await f.storage.put(png, key, "image/png")
		f.cloud.failWrite = false
		const next = await f.storage.put(Buffer.concat([png, Buffer.from("new")]), key, "image/png")
		jest.spyOn(f.manifest, "dueRepairs").mockResolvedValue([old])
		const writes = f.cloud.puts.length
		await f.storage.repairBatch()
		expect(f.cloud.puts.length).toBe(writes)
		expect((await f.manifest.current(key))!.generation).toBe(next.generation)
	})
	it("retains retry state and backoff without keeping unbounded payloads in the database", async () => {
		const f = setup()
		f.cloud.failWrite = true
		await f.storage.put(png, key, "image/png")
		await f.storage.repairBatch()
		const record = (await f.manifest.current(key))!
		expect(record.cloudAttempts).toBe(1)
		expect(record.cloudNextRetryAt.getTime()).toBeGreaterThan(Date.now())
		expect(JSON.stringify(record)).not.toContain(png.toString("base64"))
		expect(record.sha256).toBe(createHash("sha256").update(png).digest("hex"))
	})
	it("copies one immutable source generation and lists only published live records", async () => {
		const f = setup()
		await f.storage.put(png, key, "image/png", { originalName: "source" })
		const destination = key.replace("11111111", "22222222")
		await f.storage.copyFile(key, destination)
		expect(await f.storage.getFile(destination, 100)).toEqual(png)
		expect((await f.storage.getFileMetadata(destination)).metadata?.originalName).toBe("source")
		expect(await f.storage.listFiles("companies/company-a/", 100)).toEqual(
			[key, destination].sort()
		)
		await f.storage.deleteFile(key)
		expect(await f.storage.listFiles("companies/company-a/", 100)).toEqual([destination])
	})
	it("reads pre-mirror logical keys without inventing a manifest or masking a tombstone", async () => {
		const f = setup()
		f.cloud.bytes.set(`legacy/${key}`, png)
		expect(await f.storage.getFile(key, 100)).toEqual(png)
		expect(await f.manifest.current(key)).toBeNull()
		await f.storage.deleteFile(key)
		expect(await f.storage.fileExists(key)).toBe(false)
		expect(f.cloud.bytes.size).toBe(0)
	})
	it("validates active content and unsafe keys before writing an intent", async () => {
		const f = setup()
		await expect(f.storage.put(png, "../outside", "image/png")).rejects.toThrow()
		await expect(
			f.storage.put(
				Buffer.from("%PDF-1.7 /JavaScript(x)"),
				"invoices/a/1/service-invoice.pdf",
				"application/pdf"
			)
		).rejects.toThrow()
		expect(f.manifest.records.size).toBe(0)
	})
	it("reads an acknowledged cloud copy before a pending local destination", async () => {
		const f = setup()
		f.local.failWrite = true
		await f.storage.put(png, key, "image/png")
		f.local.failRead = true
		expect(await f.storage.getFile(key, 100)).toEqual(png)
		expect(f.local.gets).toEqual([])
		expect(f.cloud.gets).toHaveLength(1)
	})
	it("backs off both missing repair sources instead of starving subsequent jobs", async () => {
		const f = setup()
		f.cloud.failWrite = true
		await f.storage.put(png, key, "image/png")
		f.local.failRead = true
		f.cloud.failRead = true
		await f.storage.repairBatch()
		const row = (await f.manifest.current(key))!
		expect(row.localAvailable).toBe(false)
		expect(row.cloudAvailable).toBe(false)
		expect(row.localAttempts).toBe(1)
		expect(row.cloudAttempts).toBe(1)
		expect(row.localNextRetryAt.getTime()).toBeGreaterThan(Date.now())
		expect(row.cloudNextRetryAt.getTime()).toBeGreaterThan(Date.now())
	})
	it("does not resurrect a deleted file when a timed-out cloud PUT commits late", async () => {
		const f = setup()
		let finish: () => void = () => {}
		jest.spyOn(f.cloud, "put").mockImplementationOnce(
			async (record, bytes) =>
				new Promise<void>(resolve => {
					finish = () => {
						f.cloud.bytes.set(`${record.generation}/${record.key}`, Buffer.from(bytes))
						resolve()
					}
				})
		)
		await f.storage.put(png, key, "image/png")
		await f.storage.deleteFile(key)
		finish()
		await Promise.resolve()
		expect(f.cloud.bytes.size).toBe(1)
		await expect(f.storage.getFile(key, 100)).rejects.toMatchObject({ name: "NotFound" })
		expect((await f.manifest.current(key))!.operation).toBe("delete")
	})
	it("does not touch either physical copy if tombstone publication fails", async () => {
		const f = setup()
		const put = await f.storage.put(png, key, "image/png")
		f.manifest.failPublish = true
		await expect(f.storage.deleteFile(key)).rejects.toThrow("publication")
		expect((await f.manifest.current(key))!.generation).toBe(put.generation)
		expect(f.local.deletes).toEqual([])
		expect(f.cloud.deletes).toEqual([])
		expect(await f.storage.getFile(key, 100)).toEqual(png)
	})
	it("does not report a committed logical delete as failed if cleanup bookkeeping is lost", async () => {
		const f = setup()
		await f.storage.put(png, key, "image/png")
		f.manifest.failCleanupAck = true
		await expect(f.storage.deleteFile(key)).resolves.toBeUndefined()
		expect((await f.manifest.current(key))!.operation).toBe("delete")
		expect(f.local.bytes.size).toBe(0)
		expect(f.cloud.bytes.size).toBe(0)
		f.manifest.failCleanupAck = false
		await f.storage.repairBatch()
		expect(await f.manifest.current(key)).toMatchObject({
			localAvailable: true,
			cloudAvailable: true,
		})
	})
	it("publishes the tombstone before starting either physical cleanup", async () => {
		const f = setup()
		await f.storage.put(png, key, "image/png")
		for (const provider of [f.local, f.cloud]) {
			const remove = provider.delete.bind(provider)
			jest.spyOn(provider, "delete").mockImplementation(async (reference, signal) => {
				expect((await f.manifest.current(key))!.operation).toBe("delete")
				return remove(reference, signal)
			})
		}
		await f.storage.deleteFile(key)
		expect(await f.manifest.current(key)).toMatchObject({
			operation: "delete",
			localAvailable: true,
			cloudAvailable: true,
		})
	})
	it("repairs only the due destination when a file has mixed retry deadlines", async () => {
		const f = setup()
		const saved = await f.storage.put(png, key, "image/png")
		const record = f.manifest.records.get(saved.generation)!
		const later = new Date(Date.now() + 3_600_000)
		record.localAvailable = false
		record.cloudAvailable = false
		record.localNextRetryAt = new Date(0)
		record.cloudNextRetryAt = later
		const localWrites = f.local.puts.length,
			cloudWrites = f.cloud.puts.length
		await f.storage.repairBatch()
		expect(f.local.puts.length).toBe(localWrites + 1)
		expect(f.cloud.puts.length).toBe(cloudWrites)
		expect(await f.manifest.current(key)).toMatchObject({
			localAvailable: true,
			cloudAvailable: false,
			cloudNextRetryAt: later,
		})
	})
	it("does not reset a pending destination's future backoff when source reads fail", async () => {
		const f = setup()
		const saved = await f.storage.put(png, key, "image/png")
		const record = f.manifest.records.get(saved.generation)!
		const later = new Date(Date.now() + 3_600_000)
		record.localAvailable = false
		record.cloudAvailable = false
		record.localNextRetryAt = new Date(0)
		record.cloudNextRetryAt = later
		f.local.failRead = true
		f.cloud.failRead = true
		await f.storage.repairBatch()
		expect(await f.manifest.current(key)).toMatchObject({
			localAttempts: 1,
			cloudAttempts: 0,
			cloudNextRetryAt: later,
		})
	})
	it("respects separate retry deadlines for physical delete cleanup", async () => {
		const f = setup()
		await f.storage.put(png, key, "image/png")
		f.local.failDelete = true
		f.cloud.failDelete = true
		await f.storage.deleteFile(key)
		const record = f.manifest.records.get(f.manifest.pointers.get(key)!)!
		const later = new Date(Date.now() + 3_600_000)
		record.localNextRetryAt = new Date(0)
		record.cloudNextRetryAt = later
		f.local.failDelete = false
		f.cloud.failDelete = false
		const localDeletes = f.local.deletes.length,
			cloudDeletes = f.cloud.deletes.length
		await f.storage.repairBatch()
		expect(f.local.deletes.length).toBe(localDeletes + 1)
		expect(f.cloud.deletes.length).toBe(cloudDeletes)
		expect(await f.manifest.current(key)).toMatchObject({
			localAvailable: true,
			cloudAvailable: false,
			cloudNextRetryAt: later,
		})
	})
	it("rejects a large non-PDF at a generated invoice key before any manifest or provider operation", async () => {
		const f = setup()
		const bytes = Buffer.alloc(6 * 1024 * 1024)
		png.copy(bytes)
		const locking = jest.spyOn(f.manifest, "withKeyLock")
		await expect(
			f.storage.put(bytes, "invoices/company-a/42/service-invoice.pdf", "image/png")
		).rejects.toMatchObject({ status: 413 })
		expect(locking).not.toHaveBeenCalled()
		expect(f.manifest.records.size).toBe(0)
		expect(f.local.puts).toEqual([])
		expect(f.cloud.puts).toEqual([])
	})
	it("preserves a pending copy's future backoff when a normal read falls back to a recovered copy", async () => {
		const f = setup()
		const saved = await f.storage.put(png, key, "image/png")
		const record = f.manifest.records.get(saved.generation)!
		const later = new Date(Date.now() + 3_600_000)
		record.localAvailable = false
		record.cloudAvailable = false
		record.localNextRetryAt = later
		record.cloudNextRetryAt = later
		f.local.failRead = true
		expect(await f.storage.getFile(key, 100)).toEqual(png)
		expect(f.local.gets).toHaveLength(1)
		expect(f.cloud.gets).toHaveLength(1)
		expect(await f.manifest.current(key)).toMatchObject({
			localAvailable: false,
			cloudAvailable: false,
			localAttempts: 0,
			cloudAttempts: 0,
			localNextRetryAt: later,
			cloudNextRetryAt: later,
		})
	})
	it("does not overwrite a concurrent repair backoff using an older read snapshot", async () => {
		const f = setup()
		const saved = await f.storage.put(png, key, "image/png")
		const later = new Date(Date.now() + 3_600_000)
		jest.spyOn(f.local, "get").mockImplementationOnce(async () => {
			const concurrent = f.manifest.records.get(saved.generation)!
			concurrent.localAvailable = false
			concurrent.localNextRetryAt = later
			throw new Error("Local copy was already marked unavailable by another request")
		})
		expect(await f.storage.getFile(key, 100)).toEqual(png)
		expect(await f.manifest.current(key)).toMatchObject({
			localAvailable: false,
			localNextRetryAt: later,
		})
	})
	it("preserves shared S3 availability when this node cannot reach it and respects that node's backoff", async () => {
		const f = setup()
		const saved = await f.storage.put(png, key, "image/png")
		const record = f.manifest.records.get(saved.generation)!
		record.localAvailable = false
		f.local.bytes.clear()
		f.cloud.failRead = true
		await f.storage.repairBatch()
		expect(await f.manifest.current(key)).toMatchObject({
			localAvailable: false,
			cloudAvailable: true,
			cloudAttempts: 1,
		})
		expect(record.cloudNextRetryAt.getTime()).toBeGreaterThan(Date.now())
		const requests = f.cloud.gets.length
		await f.storage.repairBatch()
		expect(f.cloud.gets).toHaveLength(requests)
		record.localNextRetryAt = new Date(0)
		record.cloudNextRetryAt = new Date(0)
		f.cloud.failRead = false
		await f.storage.repairBatch()
		expect(await f.manifest.current(key)).toMatchObject({
			localAvailable: true,
			cloudAvailable: true,
		})
		expect(await f.storage.getFile(key, 100)).toEqual(png)
	})
	it("records a node network backoff even when a foreground read cannot find any reachable source", async () => {
		const f = setup()
		await f.storage.put(png, key, "image/png")
		f.local.bytes.clear()
		f.cloud.failRead = true
		await expect(f.storage.getFile(key, 100)).rejects.toMatchObject({ status: 503 })
		expect(await f.manifest.current(key)).toMatchObject({
			localAvailable: false,
			cloudAvailable: true,
			cloudAttempts: 1,
		})
	})
	it("invalidates a confirmed shared cloud object only on definite absence or failed integrity", async () => {
		for (const corrupt of [false, true]) {
			const f = setup()
			const saved = await f.storage.put(png, key, "image/png")
			const record = f.manifest.records.get(saved.generation)!
			record.localAvailable = false
			f.local.bytes.clear()
			if (corrupt) f.cloud.bytes.set(`${saved.generation}/${key}`, Buffer.from("damaged"))
			else f.cloud.bytes.clear()
			await expect(f.storage.getFile(key, 100)).rejects.toMatchObject({ status: 503 })
			expect((await f.manifest.current(key))!.cloudAvailable).toBe(false)
		}
	})
})

describe("operator local file backfill", () => {
	const checksum = (bytes = png) => createHash("sha256").update(bytes).digest("hex")
	it("retains legacy S3 user metadata and modification provenance in the local generation", async () => {
		const lastModified = new Date("2026-10-20T10:30:00.000Z")
		const metadata = { originalName: "original-logo.png", uploadedAt: "2026-10-20T10:00:00.000Z" }
		const legacyCloudMetadata = jest.fn(async (_key: string, signal: AbortSignal) => {
			expect(signal).toBeInstanceOf(AbortSignal)
			expect(f.manifest.locks.has(key)).toBe(true)
			return { size: png.length, metadata, lastModified }
		})
		const f = setup({ legacyCloudMetadata })
		f.cloud.bytes.set(`legacy/${key}`, png)
		await f.storage.ensureLocalCopy(key)
		expect(legacyCloudMetadata).toHaveBeenCalledTimes(2)
		expect(await f.manifest.current(key)).toMatchObject({
			metadata: { ...metadata, "qcas-legacy-last-modified": lastModified.toISOString() },
		})
		expect(f.local.puts[0]?.metadata).toEqual({
			...metadata,
			"qcas-legacy-last-modified": lastModified.toISOString(),
		})
		expect(metadata).not.toHaveProperty("qcas-legacy-last-modified")
	})
	it("does not replace already preserved generation metadata with legacy S3 metadata", async () => {
		const legacyCloudMetadata = jest.fn()
		const f = setup({ legacyCloudMetadata })
		await f.storage.put(png, key, "image/png", { originalName: "current.png" })
		await f.storage.ensureLocalCopy(key)
		expect(legacyCloudMetadata).not.toHaveBeenCalled()
		expect((await f.manifest.current(key))?.metadata).toEqual({ originalName: "current.png" })
	})
	it("fails before importing if the S3 metadata request is unavailable", async () => {
		const f = setup({
			legacyCloudMetadata: async () => {
				throw new Error("Metadata unavailable")
			},
		})
		f.cloud.bytes.set(`legacy/${key}`, png)
		await expect(f.storage.ensureLocalCopy(key)).rejects.toThrow("Metadata unavailable")
		expect(f.manifest.records.size).toBe(0)
		expect(f.local.puts).toEqual([])
		expect(f.cloud.bytes.get(`legacy/${key}`)).toEqual(png)
	})
	it.each([
		{ size: png.length + 1, metadata: { originalName: "wrong-size.png" } },
		{ size: png.length, metadata: { invalid: 12 } },
		{ size: png.length, metadata: null },
		{ size: png.length, metadata: { name: "a".repeat(8193) } },
		{ size: png.length, metadata: {}, lastModified: new Date(NaN) },
	])("rejects inconsistent or invalid legacy metadata without copying: %j", async source => {
		const f = setup({ legacyCloudMetadata: async () => source as never })
		f.cloud.bytes.set(`legacy/${key}`, png)
		await expect(f.storage.ensureLocalCopy(key)).rejects.toThrow("metadata")
		expect(f.manifest.records.size).toBe(0)
		expect(f.local.puts).toEqual([])
	})
	it("rejects a metadata-only source change during copying before publication", async () => {
		const legacyCloudMetadata = jest
			.fn()
			.mockResolvedValueOnce({ size: png.length, metadata: { originalName: "first.png" } })
			.mockResolvedValueOnce({ size: png.length, metadata: { originalName: "changed.png" } })
		const f = setup({ legacyCloudMetadata })
		f.cloud.bytes.set(`legacy/${key}`, png)
		await expect(f.storage.ensureLocalCopy(key)).rejects.toThrow("metadata changed")
		expect(await f.manifest.current(key)).toBeNull()
		expect([...f.manifest.records.values()][0]?.status).toBe("abandoned")
		expect(f.cloud.bytes.get(`legacy/${key}`)).toEqual(png)
	})
	it("preserves reserved-looking user metadata and the complete allowed metadata budget", async () => {
		const metadata = Object.fromEntries(
			Array.from({ length: 99 }, (_, index) => [`item-${index}`, String(index)])
		)
		metadata["qcas-legacy-last-modified"] = "User's original value"
		const lastModified = new Date("2026-10-20T10:30:00.000Z")
		const f = setup({
			legacyCloudMetadata: async () => ({ size: png.length, metadata, lastModified }),
		})
		f.cloud.bytes.set(`legacy/${key}`, png)
		await f.storage.ensureLocalCopy(key)
		expect((await f.manifest.current(key))?.metadata).toEqual(metadata)
	})
	it("imports a legacy cloud object under its key lock without changing or deleting its original", async () => {
		const f = setup()
		f.cloud.bytes.set(`legacy/${key}`, png)
		const get = f.cloud.get.bind(f.cloud)
		jest.spyOn(f.cloud, "get").mockImplementation(async (...args) => {
			expect(f.manifest.locks.has(key)).toBe(true)
			return get(...args)
		})
		const result = await f.storage.ensureLocalCopy(key, checksum())
		expect(result).toEqual({
			status: "copied",
			sha256: checksum(),
			size: png.length,
			generation: expect.any(String),
		})
		expect(await f.manifest.current(key)).toMatchObject({
			generation: result.generation,
			localAvailable: true,
			cloudAvailable: true,
			companyId: "company-a",
		})
		expect(f.local.bytes.get(`${result.generation}/${key}`)).toEqual(png)
		expect(f.cloud.bytes.get(`legacy/${key}`)).toEqual(png)
		expect(f.cloud.deletes).toEqual([])
		expect(f.local.deletes).toEqual([])
		expect(f.cloud.gets.filter(reference => reference.generation === null)).toHaveLength(2)
	})
	it("verifies an existing local generation idempotently without replacing its pointer or cloud copy", async () => {
		const f = setup()
		const current = await f.storage.put(png, key, "image/png")
		f.local.puts = []
		f.cloud.puts = []
		f.cloud.gets = []
		for (let run = 0; run < 2; run++) {
			expect(await f.storage.ensureLocalCopy(key, checksum())).toEqual({
				status: "verified",
				sha256: checksum(),
				size: png.length,
				generation: current.generation,
			})
		}
		expect(f.local.puts).toEqual([])
		expect(f.cloud.puts).toEqual([])
		expect(f.cloud.gets).toEqual([])
		expect(f.manifest.records.size).toBe(1)
	})
	it("repairs only the current generation, never a stale logical cloud object", async () => {
		const f = setup()
		const current = await f.storage.put(png, key, "image/png")
		f.local.bytes.clear()
		f.cloud.bytes.set(`legacy/${key}`, Buffer.concat([png, Buffer.from("old")]))
		f.cloud.gets = []
		expect(await f.storage.ensureLocalCopy(key)).toMatchObject({
			status: "copied",
			generation: current.generation,
			sha256: checksum(),
		})
		expect(f.local.bytes.get(`${current.generation}/${key}`)).toEqual(png)
		expect(f.cloud.gets).toEqual([expect.objectContaining({ generation: current.generation })])
		expect(f.manifest.records.size).toBe(1)
	})
	it("repairs corrupt local bytes and acknowledges only after verifying the replacement", async () => {
		const f = setup()
		const current = await f.storage.put(png, key, "image/png")
		f.local.bytes.set(`${current.generation}/${key}`, Buffer.from("corrupt"))
		expect(await f.storage.ensureLocalCopy(key)).toMatchObject({ status: "copied" })
		expect(f.local.bytes.get(`${current.generation}/${key}`)).toEqual(png)
		expect((await f.manifest.current(key))!.localAvailable).toBe(true)
	})
	it("does not acknowledge a local provider that reports success but stores different bytes", async () => {
		const f = setup()
		const current = await f.storage.put(png, key, "image/png")
		f.local.bytes.clear()
		jest.spyOn(f.local, "put").mockResolvedValue(undefined)
		await expect(f.storage.ensureLocalCopy(key)).rejects.toThrow()
		expect((await f.manifest.current(key))!.localAvailable).toBe(false)
		expect((await f.manifest.current(key))!.generation).toBe(current.generation)
	})
	it("does not import stale originals over a current generation when its cloud source is unavailable", async () => {
		const f = setup()
		const current = await f.storage.put(png, key, "image/png")
		f.local.bytes.clear()
		f.cloud.bytes.delete(`${current.generation}/${key}`)
		f.cloud.bytes.set(`legacy/${key}`, png)
		await expect(f.storage.ensureLocalCopy(key)).rejects.toMatchObject({ name: "NotFound" })
		expect(f.manifest.records.size).toBe(1)
		expect((await f.manifest.current(key))!.generation).toBe(current.generation)
	})
	it("never resurrects a tombstoned key even if legacy S3 bytes still exist", async () => {
		const f = setup()
		await f.storage.deleteFile(key)
		f.cloud.bytes.set(`legacy/${key}`, png)
		f.cloud.gets = []
		f.local.gets = []
		expect(await f.storage.ensureLocalCopy(key, checksum())).toEqual({ status: "deleted" })
		expect(f.cloud.gets).toEqual([])
		expect(f.local.gets).toEqual([])
		expect((await f.manifest.current(key))!.operation).toBe("delete")
	})
	it("does not publish an imported file when its mandatory local copy fails", async () => {
		const f = setup()
		f.cloud.bytes.set(`legacy/${key}`, png)
		f.local.failWrite = true
		await expect(f.storage.ensureLocalCopy(key)).rejects.toThrow("local storage")
		expect(await f.manifest.current(key)).toBeNull()
		expect(f.cloud.bytes.get(`legacy/${key}`)).toEqual(png)
	})
	it("rejects a changed legacy source before publication and retains both original and prior pointers", async () => {
		const f = setup()
		f.cloud.bytes.set(`legacy/${key}`, png)
		const put = f.local.put.bind(f.local)
		jest.spyOn(f.local, "put").mockImplementation(async (...args) => {
			await put(...args)
			f.cloud.bytes.set(`legacy/${key}`, Buffer.concat([png, Buffer.from("new")]))
		})
		await expect(f.storage.ensureLocalCopy(key)).rejects.toThrow("expected file content")
		expect(await f.manifest.current(key)).toBeNull()
		expect([...f.manifest.records.values()][0]!.status).toBe("abandoned")
		expect(f.cloud.deletes).toEqual([])
	})
	it("fails on an unreachable legacy cloud source instead of adopting an uncertain local version", async () => {
		const f = setup()
		f.cloud.failRead = true
		f.local.bytes.set(`legacy/${key}`, png)
		await expect(f.storage.ensureLocalCopy(key)).rejects.toThrow("offline")
		expect(f.local.gets).toEqual([])
		expect(f.manifest.records.size).toBe(0)
	})
	it("imports local-only legacy bytes only when the cloud confirms the original is absent", async () => {
		const f = setup()
		f.local.bytes.set(`legacy/${key}`, png)
		expect(await f.storage.ensureLocalCopy(key)).toMatchObject({
			status: "copied",
			sha256: checksum(),
		})
		expect(f.local.bytes.get(`legacy/${key}`)).toEqual(png)
	})
	it.each(["bad", "A".repeat(64), ""])(
		"rejects malformed expected checksum %j before I/O",
		async expected => {
			const f = setup()
			await expect(f.storage.ensureLocalCopy(key, expected)).rejects.toThrow("checksum")
			expect(f.cloud.gets).toEqual([])
			expect(f.local.gets).toEqual([])
			expect(f.manifest.records.size).toBe(0)
		}
	)
	it("checks current and legacy checksums before copying or changing metadata", async () => {
		const f = setup()
		f.cloud.bytes.set(`legacy/${key}`, png)
		await expect(f.storage.ensureLocalCopy(key, "a".repeat(64))).rejects.toThrow("expected file")
		expect(f.manifest.records.size).toBe(0)
		const current = await f.storage.put(png, key, "image/png")
		const count = f.local.puts.length
		await expect(f.storage.ensureLocalCopy(key, "a".repeat(64))).rejects.toThrow("expected file")
		expect(f.local.puts).toHaveLength(count)
		expect((await f.manifest.current(key))!.generation).toBe(current.generation)
	})
	it.each([Buffer.from("unsupported data"), Buffer.from("%PDF-1.7 /JavaScript(x)")])(
		"reports unsupported historical content without replacing the original",
		async bytes => {
			const f = setup()
			f.cloud.bytes.set(`legacy/${key}`, bytes)
			await expect(f.storage.ensureLocalCopy(key)).rejects.toThrow()
			expect(f.manifest.records.size).toBe(0)
			expect(f.cloud.bytes.get(`legacy/${key}`)).toEqual(bytes)
		}
	)
	it("includes the company identity for generated transaction-document archive keys", async () => {
		const f = setup()
		const documentKey = "documents/company-a/1/invoice/11111111-1111-4111-8111-111111111111.pdf"
		f.cloud.bytes.set(`legacy/${documentKey}`, Buffer.from("%PDF-1.7\n"))
		await f.storage.ensureLocalCopy(documentKey)
		expect(await f.manifest.current(documentKey)).toMatchObject({ companyId: "company-a" })
	})
})
