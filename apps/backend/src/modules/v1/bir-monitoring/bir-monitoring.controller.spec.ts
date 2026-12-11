import { HEADERS_METADATA } from "@nestjs/common/constants"

import { BirMonitoringController } from "./bir-monitoring.controller"

jest.mock("@thallesp/nestjs-better-auth", () => ({ Session: () => () => undefined }))
jest.mock("./bir-monitoring.service", () => ({ BirMonitoringService: class {} }))

const session = { user: { id: "officer" } } as never
const query = { companyId: "taxpayer-a", year: "2026", kind: "invoices" }

function fixture() {
	const service = {
		records: jest.fn(),
		companies: jest.fn(),
		creditMemoPdf: jest.fn(),
		issuedInvoice: jest.fn(),
	}
	return { controller: new BirMonitoringController(service as never), service }
}

it("passes the authenticated identity and a validated report request with page 1 by default", async () => {
	const f = fixture()
	await f.controller.records(session, query)
	expect(f.service.records).toHaveBeenCalledWith("officer", { ...query, year: 2026, page: 1 })
})

it("validates an exercise type filter for a continuity report", async () => {
	const f = fixture()
	await f.controller.records(session, { ...query, kind: "continuity", exerciseType: "backup" })
	expect(f.service.records).toHaveBeenCalledWith("officer", {
		...query,
		year: 2026,
		kind: "continuity",
		page: 1,
		exerciseType: "backup",
	})
})

it.each([
	{ year: "0999" },
	{ year: "9999" },
	{ year: ["2026", "2027"] },
	{ page: "-1" },
	{ kind: "eis_payloads" },
	{ status: "posted OR true" },
	{ exerciseType: "backup" },
	{ kind: "continuity", exerciseType: "invalid" },
	{ kind: "continuity", exerciseType: ["backup", "failover"] },
	{ actorId: "override" },
])("rejects an invalid or unrecognized report parameter %j", async fields => {
	const f = fixture()
	await expect(f.controller.records(session, { ...query, ...fields })).rejects.toMatchObject({
		status: 400,
	})
	expect(f.service.records).not.toHaveBeenCalled()
})

it("requires a signed-in identity for both read endpoints", async () => {
	const f = fixture()
	await expect(f.controller.companies(undefined)).rejects.toMatchObject({ status: 401 })
	await expect(f.controller.records(undefined, query)).rejects.toMatchObject({ status: 401 })
	expect(f.service.companies).not.toHaveBeenCalled()
	expect(f.service.records).not.toHaveBeenCalled()
})

it("serves only the scope-checked PDF as a non-cacheable attachment", async () => {
	const f = fixture()
	const bytes = Buffer.from("%PDF-1.3\n")
	f.service.creditMemoPdf.mockResolvedValue({ bytes, fileName: "credit-memo-CM-21.pdf" })
	const file = await f.controller.creditMemoPdf(session, {
		companyId: "taxpayer-a",
		adjustmentId: "21",
	})
	expect(f.service.creditMemoPdf).toHaveBeenCalledWith("officer", "taxpayer-a", 21)
	expect(file.getHeaders()).toEqual({
		type: "application/pdf",
		disposition: 'attachment; filename="credit-memo-CM-21.pdf"',
		length: bytes.byteLength,
	})
	expect(Reflect.getMetadata(HEADERS_METADATA, f.controller.creditMemoPdf)).toEqual(
		expect.arrayContaining([
			{ name: "Cache-Control", value: "private, no-store" },
			{ name: "X-Content-Type-Options", value: "nosniff" },
		])
	)
})

it.each([
	[{ companyId: "taxpayer-a", adjustmentId: "2147483648" }, 400],
	[{ companyId: "taxpayer-a", adjustmentId: ["21", "23"] }, 400],
	[{ companyId: "taxpayer-a", adjustmentId: "21", actorId: "override" }, 400],
	[{ companyId: "taxpayer-a", adjustmentId: "21" }, 401],
])("rejects invalid or unauthenticated credit memo request %j", async (input, status) => {
	const f = fixture()
	await expect(
		f.controller.creditMemoPdf(status === 401 ? undefined : session, input)
	).rejects.toMatchObject({ status })
	expect(f.service.creditMemoPdf).not.toHaveBeenCalled()
})

it("delivers officer invoice JSON as a private attachment with its checksum", async () => {
	const f = fixture()
	const response = { setHeader: jest.fn() }
	const bytes = Buffer.from('{"sample":true}')
	f.service.issuedInvoice.mockResolvedValue({
		bytes,
		fileName: "issued-sales-data.json",
		digest: "abc123",
	})
	const file = await f.controller.issuedInvoice(
		session,
		{
			companyId: "taxpayer-a",
			invoiceId: "9",
			format: "json",
		},
		response as never
	)
	expect(f.service.issuedInvoice).toHaveBeenCalledWith("officer", "taxpayer-a", 9, "json")
	expect(response.setHeader).toHaveBeenCalledWith("X-Document-Sha256", "abc123")
	expect(file.getHeaders()).toEqual({
		type: "application/json; charset=utf-8",
		disposition: 'attachment; filename="issued-sales-data.json"',
		length: bytes.byteLength,
	})
	expect(Reflect.getMetadata(HEADERS_METADATA, f.controller.issuedInvoice)).toEqual(
		expect.arrayContaining([
			{ name: "Cache-Control", value: "private, no-store" },
			{ name: "X-Content-Type-Options", value: "nosniff" },
		])
	)
})

it.each([
	[{ invoiceId: "2147483648" }, 400],
	[{ format: "draft" }, 400],
	[{ storageKey: "forged" }, 400],
	[{}, 401],
])("rejects invalid or unauthenticated issued invoice request %j", async (extra, status) => {
	const f = fixture()
	await expect(
		f.controller.issuedInvoice(
			status === 401 ? undefined : session,
			{
				companyId: "taxpayer-a",
				invoiceId: "9",
				format: "pdf",
				...extra,
			},
			{} as never
		)
	).rejects.toMatchObject({ status })
	expect(f.service.issuedInvoice).not.toHaveBeenCalled()
})
