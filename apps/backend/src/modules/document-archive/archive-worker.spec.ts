import { createHash } from "node:crypto"

import type { ArchiveJob, ArchiveRepository } from "./archive-types"
import { ArchiveWorker } from "./archive-worker"

function fixture() {
	const bytes = Buffer.from("%PDF-1.7 synthetic permanent document")
	const job = {
		id: "id",
		companyId: "company",
		invoiceId: 1,
		paymentId: 7,
		kind: "payment-receipt",
		event: "payment_recorded",
		documentNumber: "PAY-2026-000007",
		storageKey: "immutable.pdf",
		snapshot: { version: 1, receipt: { documentNo: "PAY-2026-000007" } },
		leaseToken: "lease",
		attempts: 1,
		pdfBytes: null,
		pdfSha256: null,
		byteSize: null,
	} as unknown as ArchiveJob
	const repository = {
		claim: jest.fn(async () => job),
		checkpoint: jest.fn(async (): Promise<boolean> => true),
		complete: jest.fn(async () => true),
		fail: jest.fn(async () => {}),
	} satisfies ArchiveRepository
	const render = jest.fn(async () => bytes),
		upload = jest.fn(async () => {})
	return {
		bytes,
		job,
		repository,
		render,
		upload,
		worker: new ArchiveWorker(repository, render, upload, 20),
	}
}
describe("document archive outbox worker", () => {
	it("checkpoints the exact PDF before provider I/O and acknowledges only afterward", async () => {
		const f = fixture()
		await expect(f.worker.process()).resolves.toBe(true)
		expect(f.repository.checkpoint.mock.invocationCallOrder[0]).toBeLessThan(
			f.upload.mock.invocationCallOrder[0]!
		)
		expect(f.upload.mock.invocationCallOrder[0]).toBeLessThan(
			f.repository.complete.mock.invocationCallOrder[0]!
		)
		expect(f.upload).toHaveBeenCalledWith(f.bytes, "immutable.pdf", expect.any(AbortSignal))
	})
	it("keeps failed provider work retryable without throwing a payment failure", async () => {
		const f = fixture()
		f.upload.mockRejectedValueOnce(new Error("provider offline"))
		await expect(f.worker.process()).resolves.toBe(false)
		expect(f.repository.fail).toHaveBeenCalledWith(f.job)
		expect(f.repository.complete).not.toHaveBeenCalled()
	})
	it("retries byte-identical cached PDFs instead of rerendering mutable branding", async () => {
		const f = fixture()
		f.job.pdfBytes = f.bytes
		f.job.pdfSha256 = createHash("sha256").update(f.bytes).digest("hex")
		f.job.byteSize = f.bytes.length
		await expect(f.worker.process()).resolves.toBe(true)
		expect(f.render).not.toHaveBeenCalled()
		expect(f.repository.checkpoint).not.toHaveBeenCalled()
	})
	it("prevents a renderer that lost its lease from uploading bytes", async () => {
		const f = fixture()
		f.repository.checkpoint.mockResolvedValueOnce(false)
		await expect(f.worker.process()).resolves.toBe(false)
		expect(f.upload).not.toHaveBeenCalled()
		expect(f.repository.complete).not.toHaveBeenCalled()
	})
	it("rejects corrupt cached PDFs and malformed rendered output", async () => {
		const f = fixture()
		f.job.pdfBytes = f.bytes
		f.job.pdfSha256 = "0".repeat(64)
		f.job.byteSize = f.bytes.length
		await expect(f.worker.process()).resolves.toBe(false)
		expect(f.upload).not.toHaveBeenCalled()
		const bad = fixture()
		bad.render.mockResolvedValueOnce(Buffer.from("not pdf"))
		await expect(bad.worker.process()).resolves.toBe(false)
		expect(bad.upload).not.toHaveBeenCalled()
	})
	it("aborts a cloud request at its bounded deadline", async () => {
		const f = fixture()
		f.upload.mockImplementationOnce(
			async (_bytes?: Buffer, _key?: string, signal?: AbortSignal) => {
				await new Promise((_resolve, reject) =>
					signal!.addEventListener("abort", () => reject(new Error("abort")), { once: true })
				)
			}
		)
		await expect(f.worker.process()).resolves.toBe(false)
		expect(f.repository.fail).toHaveBeenCalled()
	})
})

it("bounds a stalled renderer and never uploads its late result", async () => {
	let resolveRender!: (bytes: Buffer) => void
	const repository = {
		claim: jest.fn(async () => ({
			id: "id",
			storageKey: "immutable.pdf",
			snapshot: { version: 1 },
			pdfBytes: null,
		})),
		checkpoint: jest.fn(async () => true),
		complete: jest.fn(async () => true),
		fail: jest.fn(async () => {}),
	} as unknown as ArchiveRepository
	const render = jest.fn(
		async () =>
			new Promise<Buffer>(resolve => {
				resolveRender = resolve
			})
	)
	const upload = jest.fn(async () => {})
	const worker = new ArchiveWorker(repository, render, upload, 10)
	await expect(worker.process()).resolves.toBe(false)
	expect(repository.fail).toHaveBeenCalled()
	// The lease was released by fail. A real repository would refuse this checkpoint;
	// cancellation must also stop the late renderer before it reaches provider I/O.
	resolveRender(Buffer.from("%PDF-1.7 late"))
	await new Promise(resolve => setTimeout(resolve, 5))
	expect(upload).not.toHaveBeenCalled()
})

it("bounds each application instance to one renderer despite concurrent foreground retries", async () => {
	let finish!: (value: Buffer<ArrayBuffer>) => void
	const f = fixture()
	f.render.mockImplementationOnce(
		async () =>
			new Promise(resolve => {
				finish = resolve
			})
	)
	const first = f.worker.process()
	await Promise.resolve()
	await expect(f.worker.process()).resolves.toBe(false)
	expect(f.repository.claim).toHaveBeenCalledTimes(1)
	finish(f.bytes)
	await expect(first).resolves.toBe(true)
})
