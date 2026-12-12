import { PgDialect } from "drizzle-orm/pg-core"

import { createDBClient } from "@repo/db/client"

import { buildBirCasSalesDataPreview, formatBirCasJsonFiles } from "./bir-cas-sales-data"
import { birCasSalesInvoiceSchema } from "./bir-cas-sales-data.schema"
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

it("loads raw PostgreSQL archive timestamps with microseconds and short timezone offsets", async () => {
	const original = {
		id: "00000000-0000-4000-8000-000000000000",
		kind: "invoice",
		event: "invoice_posted",
		documentNumber: "000001",
		invoiceId: 1,
		paymentId: null,
		status: "ready",
		createdAt: "2026-11-03 11:47:59.95686+00",
		readyAt: "2026-11-03 11:48:04.469295+00",
		attempts: 1,
		lastErrorCode: null,
	}
	const qrCopy = {
		...original,
		id: "00000000-0000-4000-8000-000000000001",
		event: "invoice_qr_updated",
		createdAt: "2026-12-03 07:59:53.700505+00",
		readyAt: "2026-12-03 07:59:55.74927+00",
	}
	const execute = jest.fn().mockResolvedValue({ rows: [original, qrCopy] })
	const storage = { getFile: jest.fn(), uploadBuffer: jest.fn() }
	const service = new DocumentArchiveService(storage as never, { execute } as never)
	const before = structuredClone([original, qrCopy])
	const documents = await service.list("company-a", { invoiceId: 1 })
	expect(documents.map(row => row.id)).toEqual([qrCopy.id, original.id])
	expect(documents[0]).toMatchObject({
		createdAt: "2026-12-03T07:59:53.700Z",
		readyAt: "2026-12-03T07:59:55.749Z",
		retention: { capturedAt: "2026-12-03T07:59:53.700Z", minimumUntil: "2031-12-03T07:59:53.700Z" },
	})
	expect(documents[1]).toMatchObject({
		createdAt: "2026-11-03T11:47:59.956Z",
		readyAt: "2026-11-03T11:48:04.469Z",
	})
	expect([original, qrCopy]).toEqual(before)
	expect(execute).toHaveBeenCalledTimes(1)
	expect(storage.getFile).not.toHaveBeenCalled()
	expect(storage.uploadBuffer).not.toHaveBeenCalled()
	expect(new PgDialect().sqlToQuery(execute.mock.calls[0][0]).sql).not.toMatch(
		/INSERT|UPDATE|DELETE/
	)
})

it("normalizes an explicit database timezone offset before sorting and deriving retention", async () => {
	const execute = jest.fn().mockResolvedValue([
		{
			id: "one",
			kind: "invoice",
			event: "invoice_posted",
			createdAt: "2026-12-03 00:30:00.123456+08",
			readyAt: null,
		},
	])
	const service = new DocumentArchiveService({} as never, { execute } as never)
	await expect(service.list("company-a", { invoiceId: 1 })).resolves.toEqual([
		expect.objectContaining({
			createdAt: "2026-12-02T16:30:00.123Z",
			readyAt: null,
			retention: expect.objectContaining({ minimumUntil: "2031-12-02T16:30:00.123Z" }),
		}),
	])
})

it.each([
	"2026-02-30 07:59:53.700505+00",
	"2026-12-03 24:00:00+00",
	"2026-12-03 07:59:53",
	"not-a-date",
])("still rejects malformed database timestamp %s without substituting now", async createdAt => {
	const execute = jest
		.fn()
		.mockResolvedValue([{ id: "bad", kind: "invoice", event: "invoice_posted", createdAt }])
	const service = new DocumentArchiveService({} as never, { execute } as never)
	await expect(service.list("company-a", { invoiceId: 1 })).rejects.toThrow(
		/capture timestamp needs review/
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

it("freezes exact BIR preview facts without rebuilding them from the display amounts or current profiles", async () => {
	const source = {
		invoice: {
			id: 45,
			company_id: "company-a",
			branch_id: 7,
			invoice_no: "BR-000045",
			document_type: "sales_invoice",
			status: "posted",
			record_origin: "system_issued",
			transaction_date: "2026-12-02T00:00:00Z",
			net_amount: "112.00",
			gross_amount: "112.00",
			output_vat_amount: "12.00",
			vatable_amount: "100.00",
			withholding_tax: "2.00",
			seller_vat_registration_type: "vat",
			buyer_email: "saved-invoice@example.test",
		},
		company: {
			id: "company-a",
			legal_name: "Frozen Seller",
			tin: "123456789",
			business_address: "Head office address",
			registered_email: "head-office@example.test",
			ptu_accreditation_no: "HQ-AC-001",
			e_invoice_permit_no: "PTI-001",
		},
		branch: {
			id: 7,
			company_id: "company-a",
			code: "007",
			tin_branch_suffix: "00008",
			address: "Frozen branch address",
			contact_email: "branch@example.test",
			permit_to_use_no: "BRANCH-AC-007",
		},
		customer: {
			name: "Frozen Buyer",
			tin: "000456789",
			business_name: "Frozen Trade Name",
			address: "Frozen buyer address",
			email: "customer-profile@example.test",
		},
		lines: [
			{
				line_no: 1,
				description: "Frozen item description",
				quantity: "1.0000",
				unit: "unit",
				unit_price: "112.00",
				net_amount: "112.00",
				discount_amount: "0.00",
				output_vat_amount: "12.00",
				vat_inclusive: true,
				tax_type: "vatable",
			},
		],
	}
	const posting = {
		netAmount: "112.00",
		outputVatAmount: "12.00",
		vatableAmount: "100.00",
		vatExemptAmount: "0.00",
		zeroRatedAmount: "0.00",
		withholdingTax: "2.00",
		lines: [
			{
				lineNo: 1,
				eisItemName: "Frozen item name",
				description: "Frozen item description",
				unit: "unit",
				quantity: "1.0000",
				taxType: "vatable",
				revenueAmount: "100.00",
				outputVatAmount: "12.00",
				eisNetBase: "100.00",
				eisNetDiscount: "0.00",
				eisStatutoryDiscountAmount: "0.00",
				eisDiscountCategory: "regular",
				eisTaxSales: "100.00",
				inventoryAccountId: 5,
				cogsAmount: "77.77",
			},
		],
	}
	const execute = jest
		.fn()
		.mockResolvedValueOnce([source])
		.mockResolvedValueOnce([{ id: "issued-document" }])
	const service = new DocumentArchiveService({} as never, { execute } as never)
	await expect(
		service.captureInvoice({ execute }, 45, "invoice_posted", "actor", undefined, posting)
	).resolves.toBe("issued-document")
	const insert = new PgDialect().sqlToQuery(execute.mock.calls[1][0])
	const raw = insert.params.find(
		value => typeof value === "string" && value.startsWith('{"version":1')
	) as string
	const archived = JSON.parse(raw)
	expect(archived.eisSource).toMatchObject({
		version: 1,
		profile: "issued-invoice-sales-reporting-v1",
		invoice: {
			companyId: "company-a",
			id: 45,
			documentNo: "BR-000045",
			sellerVatRegistrationType: "vat",
			netAmount: "112.00",
			vatableAmount: "100.00",
			withholdingTax: "2.00",
		},
		seller: {
			registeredName: "Frozen Seller",
			tin: "123-456-789-00008",
			branchCode: "00008",
			address: "Frozen branch address",
			email: "branch@example.test",
			ptuNo: "BRANCH-AC-007",
			eInvoicePermitNo: "PTI-001",
		},
		buyer: {
			businessName: "Frozen Trade Name",
			email: "saved-invoice@example.test",
		},
		lines: [
			{
				eisItemName: "Frozen item name",
				quantity: "1.0000",
				eisNetBase: "100.00",
				eisStatutoryDiscountAmount: "0.00",
			},
		],
	})
	expect(archived.eisSource.lines[0]).not.toHaveProperty("inventoryAccountId")
	expect(archived.eisSource.lines[0]).not.toHaveProperty("cogsAmount")
	expect(execute).toHaveBeenCalledTimes(2)

	const preview = buildBirCasSalesDataPreview(archived, {
		companyId: "company-a",
		invoiceId: 45,
		documentNumber: "BR-000045",
		documentId: "issued-document",
	})
	const attachment = formatBirCasJsonFiles(preview, "BR-000045")
	expect(attachment.filename).toBe("bir-cas-preview-BR-000045.json")
	expect(
		birCasSalesInvoiceSchema.parse(JSON.parse(attachment.bytes.toString("utf8")))
	).toMatchObject({
		CompInvoiceId: "BR-000045",
		SellerInfo: { Tin: "123456789", BranchCd: "00008", RegAddr: "Frozen branch address" },
		BuyerInfo: { Tin: "000456789", RegNm: "Frozen Buyer" },
		ItemList: [
			{
				Nm: "Frozen item name",
				Desc: "Frozen item description",
				Qty: 1,
				UnitCost: 100,
				SalesAmt: 100,
			},
		],
		PtuNum: "BRANCH-AC-007",
		VATAmt: 12,
		WithholdIncome: 2,
		NetAmtPay: 110,
	})
})
