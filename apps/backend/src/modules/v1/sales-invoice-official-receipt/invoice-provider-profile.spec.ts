import { PgDialect } from "drizzle-orm/pg-core"

import { loadSystemProviderProfile } from "@/common/provider/system-provider-profile"

import { SalesInvoiceOfficialReceiptService } from "./sales-invoice-official-receipt.service"

jest.mock("@/common/provider/system-provider-profile", () => ({
	loadSystemProviderProfile: jest.fn(),
}))

function savedSeries(overrides: Record<string, unknown> = {}) {
	return {
		id: 1,
		companyId: "company",
		documentType: "sales_invoice",
		prefix: "",
		startNo: 1,
		endNo: 100,
		isPrimary: true,
		isActive: true,
		status: "active",
		...overrides,
	}
}

function fixture(
	series: Record<string, unknown>[] = [],
	invoiceFields: Record<string, unknown> = {},
	companyFields: Record<string, unknown> = {}
) {
	const service: any = Object.create(SalesInvoiceOfficialReceiptService.prototype)
	const company = {
		legalName: "Taxpayer Inc.",
		tradeName: "Taxpayer",
		tin: "123",
		businessAddress: "Taxpayer address",
		softwareVersion: "legacy-version",
		posSupplierTin: "legacy-supplier",
		ptuAccreditationNo: "TAXPAYER-PTU",
		createdAt: new Date("2026-01-10Z"),
		...companyFields,
	}
	service.get = jest.fn().mockResolvedValue({
		id: 1,
		companyId: "company",
		documentType: "sales_invoice",
		primaryDocumentNo: "000001",
		invoiceNo: "000001",
		receiptNo: "000001",
		netAmount: "0",
		payments: [],
		lineItems: [],
		...invoiceFields,
	})
	service.getCompany = jest.fn().mockResolvedValue(company)
	const seriesWhere = jest.fn(async _statement => series)
	const select = jest
		.fn()
		.mockReturnValueOnce({ from: () => ({ where: async () => [] }) })
		.mockReturnValueOnce({ from: () => ({ where: seriesWhere }) })
	service.db = { select }
	;(loadSystemProviderProfile as jest.Mock).mockResolvedValue({
		softwareVersion: "3.0",
		posSupplierName: "Provider Inc.",
		posSupplierTin: "000-000-000-000",
		posSupplierAddress: "Provider address",
		posSupplierAccreditationNo: "DUMMY-ACC",
		posSupplierAccreditationIssuedAt: new Date("2026-01-01Z"),
		posSupplierAccreditationValidUntil: new Date("2031-01-01Z"),
	})
	return { service, company, seriesWhere }
}

it("prints current provider identity from its table while preserving taxpayer and old company data", async () => {
	const { service, company } = fixture()
	const result = await service.preview(1, "actor")
	expect(result).toMatchObject({
		taxpayerName: "Taxpayer Inc.",
		tin: "123",
		softwareVersion: "3.0",
		posSupplierTin: "000-000-000-000",
		posSupplierAccreditationNo: "DUMMY-ACC",
		posSupplierAccreditationIssuedAt: "2026-01-01",
	})
	expect(company).toMatchObject({
		softwareVersion: "legacy-version",
		posSupplierTin: "legacy-supplier",
	})
})

it("keeps client ATP, PTU, issue date and supplier accreditation separate", async () => {
	const { service } = fixture([
		savedSeries({
			atpNo: "CLIENT-ATP",
			ptuNo: "SERIES-PTU",
			dateIssued: "2025-02-03",
			createdAt: new Date("2026-10-27Z"),
		}),
	])
	expect(await service.preview(1, "actor")).toMatchObject({
		atpNo: "CLIENT-ATP",
		permitToUseNo: "SERIES-PTU",
		dateIssued: "2025-02-03",
		accreditationNo: "DUMMY-ACC",
	})
})

it.each(["vat", "non_vat", "unconfigured"] as const)(
	"uses the company's saved %s registration for invoice previews independently of tax amounts",
	async businessTaxRegime => {
		const { service } = fixture([], { outputVat: "0.00" }, { businessTaxRegime })
		expect(await service.preview(1, "actor")).toMatchObject({
			sellerVatRegistrationType: businessTaxRegime,
		})
	}
)

it("does not pair an ATP issue date with a fallback company PTU", async () => {
	const { service } = fixture([
		savedSeries({
			atpNo: "CLIENT-ATP",
			dateIssued: "2025-02-03",
		}),
	])
	expect(await service.preview(1, "actor")).toMatchObject({
		atpNo: "CLIENT-ATP",
		permitToUseNo: "TAXPAYER-PTU",
		dateIssued: null,
	})
})

it.each([{ series: [] }, { series: [savedSeries({ createdAt: new Date("2026-10-27Z") })] }])(
	"does not invent an ATP or issue date from the client PTU or database timestamps: %j",
	async ({ series }) => {
		const { service } = fixture(series)
		expect(await service.preview(1, "actor")).toMatchObject({
			atpNo: "",
			permitToUseNo: "TAXPAYER-PTU",
			dateIssued: null,
			accreditationNo: "DUMMY-ACC",
		})
	}
)

it.each([
	{
		number: "000050",
		ptu: "OLD-PTU",
		atp: "OLD-ATP",
		date: "2025-01-02",
		range: "000001 to 000100",
	},
	{
		number: "000150",
		ptu: "NEW-PTU",
		atp: "NEW-ATP",
		date: "2026-01-02",
		range: "000101 to 000200",
	},
])("uses the issuing numeric range after rollover for invoice $number", async expected => {
	const { service, seriesWhere } = fixture(
		[
			savedSeries({
				id: 2,
				startNo: 101,
				endNo: 200,
				prefix: "NEW-IGNORED",
				atpNo: "NEW-ATP",
				ptuNo: "NEW-PTU",
				dateIssued: "2026-01-02",
			}),
			savedSeries({
				isActive: false,
				status: "exhausted",
				prefix: "OLD-IGNORED",
				atpNo: "OLD-ATP",
				ptuNo: "OLD-PTU",
				dateIssued: "2025-01-02",
			}),
		],
		{ primaryDocumentNo: expected.number, invoiceNo: expected.number, receiptNo: expected.number }
	)
	expect(await service.preview(1, "actor")).toMatchObject({
		atpNo: expected.atp,
		permitToUseNo: expected.ptu,
		dateIssued: expected.date,
		approvedInclusiveSeries: expected.range,
		receiptNo: expected.number,
	})
	const query = new PgDialect().sqlToQuery(seriesWhere.mock.calls[0]![0])
	expect(query.sql).toContain('"document_series"."company_id"')
	expect(query.sql).not.toContain('"is_active"')
	expect(query.params).toEqual(["company", true, "sales_invoice", "invoice"])
})

it("prefers the exact document type over a matching legacy invoice range", async () => {
	const { service } = fixture([
		savedSeries({ documentType: "invoice", atpNo: "LEGACY-ATP" }),
		savedSeries({ id: 2, documentType: "service_invoice", atpNo: "SERVICE-ATP" }),
		savedSeries({ id: 3, atpNo: "SALES-ATP" }),
	])
	expect(await service.preview(1, "actor")).toMatchObject({ atpNo: "SALES-ATP" })
})

it("keeps the issued number and its range width after changing the company digit setting", async () => {
	const { service } = fixture(
		[savedSeries()],
		{ primaryDocumentNo: "000000000050", invoiceNo: "000000000050", receiptNo: "000000000050" },
		{ invoiceNumberDigits: 6 }
	)
	expect(await service.preview(1)).toMatchObject({
		receiptNo: "000000000050",
		approvedInclusiveSeries: "000000000001 to 000000000100",
	})
})

it("uses a unique retired legacy range only when no exact-type range matches the number", async () => {
	const { service } = fixture([
		savedSeries({ documentType: "invoice", isActive: false, atpNo: "LEGACY-ATP" }),
		savedSeries({ id: 2, startNo: 101, endNo: 200, atpNo: "CURRENT-ATP" }),
	])
	expect(await service.preview(1, "actor")).toMatchObject({
		atpNo: "LEGACY-ATP",
		approvedInclusiveSeries: "000001 to 000100",
	})
})

it.each([
	{ series: [savedSeries({ startNo: 101, endNo: 200, atpNo: "CURRENT-ATP" })] },
	{ series: [savedSeries({ documentType: "service_invoice", atpNo: "WRONG-TYPE-ATP" })] },
	{ series: [savedSeries({ atpNo: "AMBIGUOUS-1" }), savedSeries({ id: 2, atpNo: "AMBIGUOUS-2" })] },
])(
	"leaves series metadata unset when the number has no confident issuing-range match: %j",
	async ({ series }) => {
		const { service } = fixture(series)
		expect(await service.preview(1, "actor")).toMatchObject({
			atpNo: "",
			dateIssued: null,
			approvedInclusiveSeries: "-",
			permitToUseNo: "TAXPAYER-PTU",
		})
	}
)

it.each(["SI-000001", "1.5", "9007199254740993"])(
	"does not guess a numeric issuing range from %s",
	async number => {
		const { service } = fixture([savedSeries({ atpNo: "WRONG-ATP" })], {
			primaryDocumentNo: number,
		})
		expect(await service.preview(1, "actor")).toMatchObject({
			atpNo: "",
			dateIssued: null,
			approvedInclusiveSeries: "-",
		})
	}
)

it.each([
	{ primaryDocumentNo: "", invoiceNo: "000050", receiptNo: "000051" },
	{ primaryDocumentNo: "", invoiceNo: "", receiptNo: "000050" },
])(
	"can match the persisted invoice or receipt number when a primary value is absent: %j",
	async invoiceFields => {
		const { service } = fixture([savedSeries({ atpNo: "ACTUAL-ATP" })], invoiceFields)
		expect(await service.preview(1, "actor")).toMatchObject({
			atpNo: "ACTUAL-ATP",
			receiptNo: "000050",
		})
	}
)
