import { createHash } from "node:crypto"

import type { ArchiveRepository, DocumentSnapshot } from "./archive-types"

const MAX_PDF = 20 * 1024 * 1024
export function assertArchivedPdf(bytes: Buffer) {
	if (!bytes.length || bytes.length > MAX_PDF || bytes.subarray(0, 5).toString() !== "%PDF-")
		throw new Error("DOCUMENT_PDF_INVALID")
}
/** Provider errors never leave this worker or replay the financial transaction. */
export class ArchiveWorker {
	private busy = false
	constructor(
		private readonly repository: ArchiveRepository,
		private readonly render: (snapshot: DocumentSnapshot, signal: AbortSignal) => Promise<Buffer>,
		private readonly upload: (bytes: Buffer, key: string, signal: AbortSignal) => Promise<unknown>,
		private readonly timeoutMs = 60_000
	) {}
	async process(companyId?: string, id?: string): Promise<boolean> {
		if (this.busy) return false
		this.busy = true
		try {
			return await this.processNext(companyId, id)
		} finally {
			this.busy = false
		}
	}
	private async processNext(companyId?: string, id?: string): Promise<boolean> {
		const job = await this.repository.claim(companyId, id)
		if (!job) return false
		const controller = new AbortController()
		let timer: ReturnType<typeof setTimeout> | undefined
		const deadline = new Promise<never>((_resolve, reject) => {
			timer = setTimeout(() => {
				controller.abort()
				reject(new Error("DOCUMENT_JOB_TIMEOUT"))
			}, this.timeoutMs)
		})
		try {
			return await Promise.race([
				deadline,
				(async () => {
					let bytes = job.pdfBytes
					if (!bytes) {
						bytes = await this.render(job.snapshot, controller.signal)
						controller.signal.throwIfAborted()
						assertArchivedPdf(bytes)
						const hash = createHash("sha256").update(bytes).digest("hex")
						// A renderer whose lease expired cannot publish or replace another worker's bytes.
						if (!(await this.repository.checkpoint(job, bytes, hash))) return false
						job.pdfSha256 = hash
						job.byteSize = bytes.length
					}
					assertArchivedPdf(bytes)
					if (
						createHash("sha256").update(bytes).digest("hex") !== job.pdfSha256 ||
						bytes.length !== job.byteSize
					)
						throw new Error("DOCUMENT_PDF_INTEGRITY")
					controller.signal.throwIfAborted()
					await this.upload(bytes, job.storageKey, controller.signal)
					controller.signal.throwIfAborted()
					return this.repository.complete(job)
				})(),
			])
		} catch {
			await this.repository.fail(job)
			return false
		} finally {
			if (timer) clearTimeout(timer)
		}
	}
}
