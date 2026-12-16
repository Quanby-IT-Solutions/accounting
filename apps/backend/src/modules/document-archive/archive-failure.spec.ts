import { Logger, ServiceUnavailableException } from "@nestjs/common"
import { PgDialect } from "drizzle-orm/pg-core"

import {
	InvoicePdfTimeoutError,
	markInvoicePdfFailure,
} from "../v1/sales-invoice-official-receipt/invoice-pdf-job"
import { renderInvoicePdf } from "../v1/sales-invoice-official-receipt/qlegal-invoice-pdf"
import { DocumentArchiveService } from "./document-archive.service"

jest.mock("@repo/db/client", () => ({ createDBClient: jest.fn() }))
jest.mock("../s3/s3.service", () => ({ S3Service: class {} }))
jest.mock("../v1/sales-invoice-official-receipt/qlegal-invoice-pdf", () => ({
	renderInvoicePdf: jest.fn(),
}))

const ID = "11111111-1111-4111-8111-111111111111"
const PRIVATE =
	"https://private-host/documents/company-a/45/secret.pdf?token=private-token Juan Cruz"
const PDF = Buffer.from("%PDF-1.7 synthetic")

function fixture(storage: Record<string, unknown> = {}) {
	const queries: { sql: string; params: unknown[] }[] = []
	const failOn = { text: "", error: undefined as unknown }
	const execute = jest.fn(async query => {
		const compiled = new PgDialect().sqlToQuery(query)
		queries.push(compiled)
		if (failOn.text && compiled.sql.includes(failOn.text)) {
			if (failOn.error) throw failOn.error
			return []
		}
		if (compiled.sql.includes("WITH candidate"))
			return [
				{
					id: ID,
					company_id: "company-a",
					invoice_id: 45,
					storage_key: "documents/company-a/45/secret.pdf",
					document_number: "000101",
					snapshot: { receipt: { customerName: "Juan Cruz" }, template: {} },
					lease_token: "22222222-2222-4222-8222-222222222222",
					attempts: 3,
					pdf_bytes: null,
				},
			]
		return [{ id: ID }]
	})
	const service = new DocumentArchiveService(
		{ uploadBuffer: async () => ({}), getFile: async () => PDF, ...storage } as never,
		{ execute } as never
	)
	return { service, queries, failOn, process: () => service.processDocument("company-a", ID) }
}

describe("RON-422: a saved PDF that fails records the step and a safe reason", () => {
	let warn: jest.SpyInstance
	const render = jest.mocked(renderInvoicePdf)
	beforeEach(() => {
		render.mockReset().mockResolvedValue(PDF)
		warn = jest.spyOn(Logger.prototype, "warn").mockImplementation()
	})
	afterEach(() => warn.mockRestore())

	const storageFailure = (fields: object) => ({
		uploadBuffer: async () => {
			throw Object.assign(new Error(PRIVATE), fields)
		},
	})

	it.each<[string, string, () => ReturnType<typeof fixture>]>([
		[
			"render",
			"PDF_BROWSER_UNAVAILABLE",
			() => {
				render.mockRejectedValue(
					markInvoicePdfFailure(new ServiceUnavailableException(PRIVATE), "PDF_BROWSER_UNAVAILABLE")
				)
				return fixture()
			},
		],
		[
			"render",
			"PDF_LOGO_UNREADABLE",
			() => {
				render.mockRejectedValue(markInvoicePdfFailure(new Error(PRIVATE), "PDF_LOGO_UNREADABLE"))
				return fixture()
			},
		],
		[
			"render",
			"PDF_RENDER_TIMEOUT",
			() => {
				render.mockRejectedValue(new InvoicePdfTimeoutError())
				return fixture()
			},
		],
		[
			"render",
			"PDF_RENDER_FAILED",
			() => {
				render.mockRejectedValue(Object.assign(new Error(PRIVATE), { code: PRIVATE }))
				return fixture()
			},
		],
		[
			"render",
			"DOCUMENT_PDF_INVALID",
			() => {
				render.mockResolvedValue(Buffer.from("not a pdf"))
				return fixture()
			},
		],
		[
			"upload",
			"STORAGE_ACCESS_DENIED",
			() => fixture(storageFailure({ $metadata: { httpStatusCode: 403 } })),
		],
		["upload", "STORAGE_TIMEOUT", () => fixture(storageFailure({ name: "TimeoutError" }))],
		["upload", "STORAGE_UNAVAILABLE", () => fixture(storageFailure({}))],
		[
			"upload",
			"DOCUMENT_STORAGE_UNREADABLE",
			() => fixture({ getFile: async () => Buffer.from("other") }),
		],
		[
			"save",
			"DATABASE_57P01",
			() => {
				const f = fixture()
				f.failOn.text = "SET pdf_bytes"
				f.failOn.error = Object.assign(new Error(PRIVATE), { cause: { code: "57P01" } })
				return f
			},
		],
	])("step %s, reason %s", async (step, reason, setup) => {
		const f = setup()
		await expect(f.process()).resolves.toBe(false)
		const failed = f.queries.find(query => query.sql.includes("status='pending'"))!
		expect(failed.params).toContain(reason)
		expect(warn).toHaveBeenCalledTimes(1)
		const line = String(warn.mock.calls[0][0])
		expect(line).toContain(`step=${step} reason=${reason}`)
		expect(line).toMatch(/document=[a-f0-9]{12} attempt=3/)
		expect(line).not.toMatch(/private|https|secret|Juan|company-a|000101|11111111/)
	})

	it("says when another server took over a document", async () => {
		const f = fixture()
		f.failOn.text = "SET pdf_bytes"
		await expect(f.process()).resolves.toBe(false)
		expect(String(warn.mock.calls[0][0])).toContain("step=save reason=LEASE_LOST")
		expect(f.queries.some(query => query.sql.includes("status='pending'"))).toBe(false)
	})

	it("logs nothing for a PDF that is saved", async () => {
		await expect(fixture().process()).resolves.toBe(true)
		expect(warn).not.toHaveBeenCalled()
	})

	it("a person's retry does not wait for the automatic retry time; background work does", async () => {
		const f = fixture()
		await f.process()
		expect(f.queries[0]!.sql).not.toContain("next_attempt_at<=now()")
		// The lease still keeps two servers off one document.
		expect(f.queries[0]!.sql).toContain("lease_until<now()")
		const background = fixture()
		await (background.service as unknown as { drain(): Promise<void> }).drain()
		expect(background.queries[0]!.sql).toContain("next_attempt_at<=now()")
	})

	it.each([
		["true", "on"],
		["false", "off"],
	])("says at startup whether this server prepares saved PDFs (%s)", (value, shown) => {
		const log = jest.spyOn(Logger.prototype, "log").mockImplementation()
		jest.replaceProperty(process, "env", { ...process.env, BACKGROUND_JOBS_ENABLED: value })
		const { service } = fixture()
		service.onModuleInit()
		service.onModuleDestroy()
		expect(String(log.mock.calls[0]?.[0])).toContain(`Saved PDF background jobs are ${shown}`)
		jest.restoreAllMocks()
	})
})
