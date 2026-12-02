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
	expect(query.sql).toMatch(/WHERE company_id=\$1 AND invoice_id=\$2 AND kind=\$3/)
	expect(query.sql).toContain('SELECT * FROM scoped ORDER BY "createdAt" DESC,id DESC LIMIT 100')
	expect(query.sql).toContain("WHERE kind='invoice' AND event='invoice_posted'")
	expect(query.params).toEqual(["company-a", 45, "invoice"])
})

it("returns original issued metadata alongside99 recent versions without touching retained bytes", async () => {
	const original = {
		id: "00000000-0000-4000-8000-000000000000",
		kind: "invoice",
		event: "invoice_posted",
		documentNumber: "INV-ORIGINAL",
		invoiceId: 45,
		paymentId: null,
		status: "ready",
		createdAt: "2024-02-29T01:02:03.004Z",
		readyAt: "2024-02-29T01:03:00.000Z",
		attempts: 1,
		lastErrorCode: null,
	}
	const recent = Array.from({ length: 100 }, (_, index) => ({
		...original,
		id: `document-${index}`,
		event: "draft_updated",
		createdAt: new Date(Date.UTC(2026, 0, 1, 0, index)),
	}))
	const storage = { getFile: jest.fn(), uploadBuffer: jest.fn() }
	const execute = jest.fn().mockResolvedValue([...recent, original])
	const service = new DocumentArchiveService(storage as never, { execute } as never)
	const documents = await service.list("company-a", { invoiceId: 45, kind: "invoice" })
	expect(documents).toHaveLength(100)
	expect(documents.at(-1)).toMatchObject({
		...original,
		retention: {
			minimumUntil: "2029-02-28T01:02:03.004Z",
			automaticPurge: false,
			publicLinkExpiryIndependent: true,
		},
	})
	const query = new PgDialect().sqlToQuery(execute.mock.calls[0][0])
	expect(query.params).toEqual(["company-a", 45, "invoice"])
	expect(query.sql).not.toMatch(/UPDATE|DELETE|INSERT|snapshot|pdf_bytes/)
	expect(storage.getFile).not.toHaveBeenCalled()
	expect(storage.uploadBuffer).not.toHaveBeenCalled()
})

it("keeps original candidate selection inside the same company/source filter", async () => {
	const execute = jest.fn().mockResolvedValue([])
	const service = new DocumentArchiveService({} as never, { execute } as never)
	await service.list("company-other", { invoiceId: 99 })
	const query = new PgDialect().sqlToQuery(execute.mock.calls[0][0])
	expect(query.params).toEqual(["company-other", 99])
	expect(query.sql).toContain("WITH scoped AS MATERIALIZED")
	expect(query.sql).toContain("FROM transaction_documents WHERE company_id=$1 AND invoice_id=$2")
	expect(query.sql).toContain(
		"SELECT * FROM scoped WHERE kind='invoice' AND event='invoice_posted'"
	)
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

it("writes new source identity only on a fresh capture, without changing source or old archives", async () => {
	const source = {
		invoice: {
			id: 45,
			company_id: "company-a",
			branch_id: null,
			invoice_no: "000045",
			status: "draft",
			transaction_date: "2026-12-02T00:00:00Z",
			net_amount: "0.00",
			balance_due: "0.00",
		},
		company: {
			id: "company-a",
			legal_name: "Seller",
			tin: "123456789",
			business_address: "Registered address",
		},
		lines: [],
	}
	const before = structuredClone(source)
	const execute = jest
		.fn()
		.mockResolvedValueOnce([source])
		.mockResolvedValueOnce([{ id: "new-document" }])
	const service = new DocumentArchiveService({} as never, { execute } as never)
	await expect(service.captureInvoice({ execute }, 45, "draft_created", "actor")).resolves.toBe(
		"new-document"
	)
	const insert = new PgDialect().sqlToQuery(execute.mock.calls[1][0])
	const raw = insert.params.find(
		value => typeof value === "string" && value.startsWith('{"version":1')
	) as string
	expect(JSON.parse(raw).sourceIdentity).toEqual({
		companyId: "company-a",
		invoiceId: 45,
		branchId: null,
		paymentId: null,
	})
	expect(insert.sql).toContain("INSERT INTO transaction_documents")
	expect(insert.sql).not.toMatch(/UPDATE transaction_documents|DELETE/)
	expect(source).toEqual(before)
})

it("rejects a missing joined branch on a fresh capture before writing archive provenance", async () => {
	const source = {
		invoice: { id: 45, company_id: "company-a", branch_id: 2 },
		company: { id: "company-a" },
		branch: null,
		lines: [],
	}
	const execute = jest.fn().mockResolvedValue([source])
	const service = new DocumentArchiveService({} as never, { execute } as never)
	await expect(service.captureInvoice({ execute }, 45, "draft_created", "actor")).rejects.toThrow(
		"DOCUMENT_SOURCE_BRANCH_IDENTITY_INVALID"
	)
	expect(execute).toHaveBeenCalledTimes(1)
	const query = new PgDialect().sqlToQuery(execute.mock.calls[0][0])
	expect(query.sql).not.toMatch(/INSERT|UPDATE|DELETE/)
})
