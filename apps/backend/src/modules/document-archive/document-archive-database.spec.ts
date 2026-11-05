import { PgDialect } from "drizzle-orm/pg-core"

import { createDBClient } from "@repo/db/client"

import { DocumentArchiveService } from "./document-archive.service"

jest.mock("@repo/db/client", () => ({ createDBClient: jest.fn(() => ({})) }))
jest.mock("../s3/s3.service", () => ({ S3Service: class {} }))
jest.mock("../v1/sales-invoice-official-receipt/qlegal-invoice-pdf", () => ({
	renderInvoicePdf: jest.fn(),
}))

afterEach(() => jest.clearAllMocks())

it("retains the shared application client for normal one-argument construction", () => {
	new DocumentArchiveService({} as never)
	expect(createDBClient).toHaveBeenCalledTimes(1)
})

it("uses an explicitly supplied command client without opening or closing the shared pool", () => {
	const owned = { $client: { end: jest.fn() } }
	const storage = { onModuleInit: jest.fn(), uploadBuffer: jest.fn() }
	const timers = jest.spyOn(global, "setInterval")
	new DocumentArchiveService(storage as never, owned as never)
	expect(createDBClient).not.toHaveBeenCalled()
	expect(owned.$client.end).not.toHaveBeenCalled()
	expect(storage.onModuleInit).not.toHaveBeenCalled()
	expect(storage.uploadBuffer).not.toHaveBeenCalled()
	expect(timers).not.toHaveBeenCalled()
	timers.mockRestore()
})

it("filters invoice-kind documents in SQL before applying the history limit", async () => {
	const execute = jest.fn().mockResolvedValue([])
	const service = new DocumentArchiveService({} as never, { execute } as never)
	await service.list("company-a", { invoiceId: 45, kind: "invoice" })
	const query = new PgDialect().sqlToQuery(execute.mock.calls[0][0])
	expect(query.sql).toMatch(
		/WHERE company_id=\$1 AND invoice_id=\$2 AND kind=\$3 ORDER BY.* LIMIT 100/
	)
	expect(query.params).toEqual(["company-a", 45, "invoice"])
})

it("keeps existing mixed document histories unchanged when no kind is requested", async () => {
	const execute = jest.fn().mockResolvedValue([])
	const service = new DocumentArchiveService({} as never, { execute } as never)
	await service.list("company-a", { invoiceId: 45, paymentId: 9 })
	const query = new PgDialect().sqlToQuery(execute.mock.calls[0][0])
	expect(query.params).toEqual(["company-a", 45, 9])
	expect(query.sql).not.toMatch(/AND kind=/)
})

it("does not queue a newly rendered tax invoice for a historical source record", async () => {
	const execute = jest.fn().mockResolvedValue([{ invoice: { record_origin: "historical" } }])
	const service = new DocumentArchiveService({} as never, { execute } as never)
	await expect(
		service.captureInvoice({ execute } as never, 45, "draft_created", "actor")
	).resolves.toBeNull()
	expect(execute).toHaveBeenCalledTimes(1)
})
