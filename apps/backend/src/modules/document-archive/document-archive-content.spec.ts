import { Logger, NotFoundException, ServiceUnavailableException } from "@nestjs/common"
import { createHash } from "node:crypto"
import { PgDialect } from "drizzle-orm/pg-core"

import { renderInvoicePdf } from "../v1/sales-invoice-official-receipt/qlegal-invoice-pdf"
import { DocumentArchiveService } from "./document-archive.service"

jest.mock("@repo/db/client", () => ({ createDBClient: jest.fn() }))
jest.mock("../s3/s3.service", () => ({ S3Service: class {} }))
jest.mock("../v1/sales-invoice-official-receipt/qlegal-invoice-pdf", () => ({
	renderInvoicePdf: jest.fn(),
}))

const id = "c4c1bd33-5fd6-456b-bfe1-4f2d532fb8b0"
const company = "company-a"
const bytes = Buffer.from("%PDF-1.7 exact immutable invoice bytes")
const hash = createHash("sha256").update(bytes).digest("hex")
function fixture() {
	const row = {
		status: "ready",
		storage_key: "documents/company-a/293/invoice/saved.pdf",
		pdf_sha256: hash,
		byte_size: bytes.length,
		document_number: "000293",
		kind: "invoice",
		invoice_id: 293,
		invoice_status: null as string | null,
	}
	const execute = jest.fn().mockResolvedValueOnce([row]).mockResolvedValue([])
	const storage = { getFile: jest.fn().mockResolvedValue(bytes), uploadBuffer: jest.fn() }
	const service = new DocumentArchiveService(storage as never, { execute } as never)
	return { row, execute, storage, service }
}

describe("saved document content availability", () => {
	let warn: jest.SpyInstance
	beforeEach(() => {
		warn = jest.spyOn(Logger.prototype, "warn").mockImplementation(() => {})
		jest.mocked(renderInvoicePdf).mockReset()
	})
	afterEach(() => {
		jest.restoreAllMocks()
		jest.useRealTimers()
	})

	it("serves the exact verified storage bytes and does not fetch retained payloads on healthy reads", async () => {
		const f = fixture()
		await expect(f.service.getContent(company, id)).resolves.toEqual({
			bytes,
			filename: `invoice-000293-${id}.pdf`,
		})
		expect(f.storage.getFile).toHaveBeenCalledWith(
			f.row.storage_key,
			20 * 1024 * 1024,
			expect.any(AbortSignal)
		)
		expect(f.execute).toHaveBeenCalledTimes(1)
		expect(warn).not.toHaveBeenCalled()
		expect(renderInvoicePdf).not.toHaveBeenCalled()
	})

	it("keeps metadata and optional retained-byte lookups bound to the authenticated company and immutable version", async () => {
		const f = fixture()
		f.storage.getFile.mockRejectedValue(new Error("storage unavailable"))
		f.execute.mockResolvedValue([{ pdf_bytes: bytes }])
		await expect(f.service.getContent(company, id)).resolves.toHaveProperty("bytes", bytes)
		const dialect = new PgDialect()
		const first = dialect.sqlToQuery(f.execute.mock.calls[0]![0])
		const fallback = dialect.sqlToQuery(f.execute.mock.calls[1]![0])
		expect(first.sql).toMatch(/WHERE id=\$1::uuid AND company_id=\$2/)
		expect(first.params).toEqual([id, company])
		expect(fallback.sql).toMatch(/WHERE id=\$1::uuid AND company_id=\$2 AND status='ready'/)
		expect(fallback.params).toEqual([
			id,
			company,
			f.row.storage_key,
			hash,
			bytes.length,
			20 * 1024 * 1024,
		])
		expect(fallback.sql).toMatch(/octet_length\(pdf_bytes\) BETWEEN 1 AND \$6/)
		expect(fallback.sql).toContain("octet_length(pdf_bytes)=byte_size")
		expect(f.storage.uploadBuffer).not.toHaveBeenCalled()
		expect(renderInvoicePdf).not.toHaveBeenCalled()
	})

	it("does not read storage or retained bytes for another company's missing document", async () => {
		const f = fixture()
		f.execute.mockReset().mockResolvedValue([])
		await expect(f.service.getContent("company-b", id)).rejects.toBeInstanceOf(NotFoundException)
		expect(f.storage.getFile).not.toHaveBeenCalled()
		expect(f.execute).toHaveBeenCalledTimes(1)
	})

	it("does not fetch renditions or rebuild a missing original in original-only mode", async () => {
		const f = fixture()
		f.row.invoice_status = "posted"
		f.storage.getFile.mockRejectedValueOnce(
			Object.assign(new Error("missing"), { name: "NoSuchKey" })
		)
		await expect(
			f.service.getContent(company, id, undefined, { originalOnly: true })
		).rejects.toMatchObject({
			status: 503,
			response: expect.objectContaining({ code: "DOCUMENT_PDF_UNAVAILABLE" }),
		})
		const queries = f.execute.mock.calls.map(([query]) => new PgDialect().sqlToQuery(query).sql)
		expect(queries).toHaveLength(2)
		expect(queries[1]).toContain("SELECT pdf_bytes")
		expect(f.storage.uploadBuffer).not.toHaveBeenCalled()
		expect(renderInvoicePdf).not.toHaveBeenCalled()
	})

	it("reprints a posted invoice without the draft watermark and keeps the snapshotted amounts", async () => {
		const f = fixture()
		f.row.invoice_status = "posted"
		const clean = Buffer.from("%PDF-1.7 issued without a draft watermark")
		const snapshot = {
			receipt: {
				documentNo: "000293",
				companyId: company,
				isDraft: true,
				documentStatus: "draft",
				netAmount: 3157.14,
				totalAmountDue: 3157.14,
			},
			template: { templateType: "vat_invoice" },
		}
		jest.mocked(renderInvoicePdf).mockResolvedValue(clean)
		f.storage.getFile.mockResolvedValue(clean)
		f.storage.uploadBuffer.mockResolvedValue({ key: "issued.pdf" })
		f.execute.mockReset().mockImplementation(async query => {
			const sql = new PgDialect().sqlToQuery(query).sql
			if (sql.includes("SELECT status,")) return [f.row]
			if (sql.includes("SELECT snapshot")) return [{ snapshot }]
			if (sql.includes("FROM transaction_document_repairs")) return []
			if (sql.includes("INSERT INTO transaction_document_repairs")) return [{ document_id: id }]
			return []
		})
		await expect(f.service.getContent(company, id, "actor-1")).resolves.toEqual({
			bytes: clean,
			filename: `invoice-000293-${id}.pdf`,
		})
		expect(renderInvoicePdf).toHaveBeenCalledWith(
			expect.objectContaining({
				isDraft: false,
				documentStatus: "posted",
				documentNo: "000293",
				netAmount: 3157.14,
				totalAmountDue: 3157.14,
			}),
			snapshot.template
		)
		expect(JSON.stringify(f.execute.mock.calls)).not.toMatch(/UPDATE sales_invoice|password|secret/)
	})

	it("rebuilds a missing stored PDF from the posted snapshot and keeps the invoice unchanged", async () => {
		const f = fixture()
		const restored = Buffer.from("%PDF-1.7 restored from the posted snapshot")
		const snapshot = {
			receipt: { documentNo: "000293", companyId: company },
			template: { templateType: "vat_invoice" },
		}
		jest.mocked(renderInvoicePdf).mockResolvedValue(restored)
		f.storage.getFile
			.mockRejectedValueOnce(Object.assign(new Error("missing object"), { name: "NoSuchKey" }))
			.mockResolvedValue(restored)
		f.storage.uploadBuffer.mockResolvedValue({ key: "restored.pdf" })
		f.execute.mockReset().mockImplementation(async query => {
			const sql = new PgDialect().sqlToQuery(query).sql
			if (sql.includes("SELECT status,")) return [f.row]
			if (sql.includes("FROM transaction_document_repairs")) return []
			if (sql.includes("SELECT snapshot")) return [{ snapshot }]
			if (sql.includes("INSERT INTO transaction_document_repairs")) return [{ document_id: id }]
			return []
		})
		await expect(f.service.getContent(company, id, "actor-1")).resolves.toEqual({
			bytes: restored,
			filename: `invoice-000293-${id}.pdf`,
		})
		expect(renderInvoicePdf).toHaveBeenCalledWith(snapshot.receipt, snapshot.template)
		expect(f.storage.uploadBuffer).toHaveBeenCalledWith(
			restored,
			expect.stringMatching(/^documents\/company-a\/293\/invoice\/[a-f0-9-]{36}\.pdf$/),
			"application/pdf",
			undefined,
			expect.any(AbortSignal)
		)
		const insert = f.execute.mock.calls
			.map(call => new PgDialect().sqlToQuery(call[0]).sql)
			.find(sql => sql.includes("INSERT INTO transaction_document_repairs"))
		expect(insert).toContain("ON CONFLICT (document_id) DO NOTHING")
		expect(JSON.stringify(f.execute.mock.calls)).not.toMatch(/UPDATE sales_invoice|password|secret/)
	})

	it("still returns a verified rebuild when the repair record cannot be saved", async () => {
		const f = fixture()
		const restored = Buffer.from("%PDF-1.7 restored before the repair table exists")
		jest.mocked(renderInvoicePdf).mockResolvedValue(restored)
		f.storage.getFile
			.mockRejectedValueOnce(Object.assign(new Error("missing object"), { name: "NoSuchKey" }))
			.mockResolvedValue(restored)
		f.storage.uploadBuffer.mockResolvedValue({ key: "restored.pdf" })
		f.execute.mockReset().mockImplementation(async query => {
			const sql = new PgDialect().sqlToQuery(query).sql
			if (sql.includes("SELECT status,")) return [f.row]
			if (sql.includes("FROM transaction_document_repairs")) return []
			if (sql.includes("SELECT snapshot"))
				return [
					{
						snapshot: {
							receipt: { documentNo: "000293" },
							template: { templateType: "vat_invoice" },
						},
					},
				]
			if (sql.includes("INSERT INTO transaction_document_repairs"))
				throw new Error("relation transaction_document_repairs does not exist")
			return []
		})
		await expect(f.service.getContent(company, id, "actor-1")).resolves.toEqual({
			bytes: restored,
			filename: `invoice-000293-${id}.pdf`,
		})
		expect(warn).toHaveBeenCalledWith(
			expect.stringMatching(/^Saved PDF restore was stored but not recorded document=[a-f0-9]{12}$/)
		)
		expect(JSON.stringify(warn.mock.calls)).not.toMatch(
			/does not exist|storage_key|password|secret/
		)
	})

	it("distinguishes pending preparation from a ready document's unavailable storage", async () => {
		const f = fixture()
		f.row.status = "pending"
		await expect(f.service.getContent(company, id)).rejects.toMatchObject({
			status: 503,
			response: expect.objectContaining({ code: "DOCUMENT_PDF_PENDING" }),
		})
		expect(f.storage.getFile).not.toHaveBeenCalled()
		expect(f.execute).toHaveBeenCalledTimes(1)
	})

	it.each([
		[
			"missing",
			Object.assign(new Error("private bucket/key"), { name: "NoSuchKey" }),
			"STORAGE_NOT_FOUND",
		],
		[
			"denied",
			{ cause: { name: "AccessDenied", message: "private access token" } },
			"STORAGE_ACCESS_DENIED",
		],
		["timeout", { name: "TimeoutError", message: "private endpoint" }, "STORAGE_TIMEOUT"],
		[
			"unknown",
			{ code: "private arbitrary provider code", message: "private credentials" },
			"STORAGE_UNAVAILABLE",
		],
	])(
		"classifies %s storage failure without leaking private provider details",
		async (_label, error, code) => {
			const f = fixture()
			f.storage.getFile.mockRejectedValue(error)
			await expect(f.service.getContent(company, id)).rejects.toMatchObject({
				status: 503,
				response: expect.objectContaining({ code: "DOCUMENT_PDF_UNAVAILABLE" }),
			})
			expect(warn).toHaveBeenCalledWith(expect.stringContaining(`[${code}]`))
			expect(JSON.stringify(warn.mock.calls)).not.toMatch(
				/private|bucket\/key|credentials|access token/
			)
			expect(renderInvoicePdf).not.toHaveBeenCalled()
			expect(f.storage.uploadBuffer).not.toHaveBeenCalled()
		}
	)

	it.each([
		[Buffer.from("%PDF-1.7 wrong bytes"), hash, bytes.length],
		[bytes, hash, bytes.length + 1],
		[
			Buffer.from("<html>not a PDF</html>"),
			createHash("sha256").update("<html>not a PDF</html>").digest("hex"),
			22,
		],
	])(
		"refuses corrupt or non-PDF storage and retained bytes",
		async (stored, expectedHash, expectedSize) => {
			const f = fixture()
			f.row.pdf_sha256 = expectedHash
			f.row.byte_size = expectedSize
			f.storage.getFile.mockResolvedValue(stored)
			f.execute.mockResolvedValue([{ pdf_bytes: stored }])
			await expect(f.service.getContent(company, id)).rejects.toMatchObject({
				status: 503,
				response: expect.objectContaining({ code: "DOCUMENT_PDF_INTEGRITY_FAILED" }),
			})
			expect(renderInvoicePdf).not.toHaveBeenCalled()
		}
	)

	it("can serve a verified retained immutable copy when the storage copy fails integrity", async () => {
		const f = fixture()
		f.storage.getFile.mockResolvedValue(Buffer.from("%PDF-1.7 different generation"))
		f.execute.mockResolvedValue([{ pdf_bytes: bytes }])
		await expect(f.service.getContent(company, id)).resolves.toHaveProperty("bytes", bytes)
		expect(f.storage.uploadBuffer).not.toHaveBeenCalled()
	})

	it("never surfaces a fallback database error or rerenders a missing old document", async () => {
		const f = fixture()
		f.storage.getFile.mockRejectedValue(new Error("private storage"))
		f.execute.mockRejectedValue(
			new Error("postgres://private-user:private-password@private-host/db")
		)
		await expect(f.service.getContent(company, id)).rejects.toBeInstanceOf(
			ServiceUnavailableException
		)
		expect(renderInvoicePdf).not.toHaveBeenCalled()
		expect(JSON.stringify(warn.mock.calls)).not.toContain("postgres://")
	})

	it("bounds a stalled storage provider even when it ignores cancellation", async () => {
		jest.useFakeTimers()
		const f = fixture()
		f.storage.getFile.mockImplementation(() => new Promise<Buffer>(() => {}))
		const result = f.service.getContent(company, id)
		const failure = expect(result).rejects.toMatchObject({
			status: 503,
			response: expect.objectContaining({ code: "DOCUMENT_PDF_UNAVAILABLE" }),
		})
		await jest.advanceTimersByTimeAsync(20_000)
		await failure
		expect(f.storage.getFile.mock.calls[0]![2].aborted).toBe(true)
		expect(warn).toHaveBeenCalledWith(expect.stringContaining("[STORAGE_TIMEOUT]"))
		expect(renderInvoicePdf).not.toHaveBeenCalled()
	})

	it("recovers verified checkpoint bytes before the viewer deadline when storage stalls", async () => {
		jest.useFakeTimers()
		const f = fixture()
		f.storage.getFile.mockImplementation(() => new Promise<Buffer>(() => {}))
		f.execute.mockResolvedValue([{ pdf_bytes: bytes }])
		const result = f.service.getContent(company, id)
		await jest.advanceTimersByTimeAsync(20_000)
		await expect(result).resolves.toHaveProperty("bytes", bytes)
		expect(f.storage.getFile.mock.calls[0]![2].aborted).toBe(true)
		expect(f.storage.uploadBuffer).not.toHaveBeenCalled()
		expect(renderInvoicePdf).not.toHaveBeenCalled()
	})

	it("throttles repeated failure diagnostics for the same immutable document", async () => {
		const f = fixture()
		f.storage.getFile.mockRejectedValue(new Error("unavailable"))
		f.execute.mockReset().mockImplementation(async query => {
			const sql = new PgDialect().sqlToQuery(query).sql
			return sql.includes("SELECT status,") ? [f.row] : []
		})
		const now = jest.spyOn(Date, "now").mockReturnValue(0)
		await expect(f.service.getContent(company, id)).rejects.toBeInstanceOf(
			ServiceUnavailableException
		)
		now.mockReturnValue(15_000)
		await expect(f.service.getContent(company, id)).rejects.toBeInstanceOf(
			ServiceUnavailableException
		)
		expect(warn).toHaveBeenCalledTimes(1)
		now.mockReturnValue(60_000)
		await expect(f.service.getContent(company, id)).rejects.toBeInstanceOf(
			ServiceUnavailableException
		)
		expect(warn).toHaveBeenCalledTimes(2)
	})
})
