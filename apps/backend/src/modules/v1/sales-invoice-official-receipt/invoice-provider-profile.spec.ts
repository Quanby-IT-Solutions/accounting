import { PgDialect } from "drizzle-orm/pg-core"

import { calculateInvoiceAmounts } from "@repo/contracts/invoice-calculation"
import { PRODUCT_IDENTITY, PRODUCT_VERSION_LABEL } from "@repo/contracts/product-identity"
import { BENEFICIARY_ID_TYPES } from "@repo/contracts/receipt-template"

import { loadSystemProviderProfile } from "@/common/provider/system-provider-profile"

import { qlegalReceiptPreview } from "./qlegal-invoice-pdf"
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
	companyFields: Record<string, unknown> = {},
	taxes: Record<string, unknown>[] = []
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
	const taxWhere = jest.fn(async _statement => taxes)
	const select = jest
		.fn()
		.mockReturnValueOnce({ from: () => ({ where: async () => [] }) })
		.mockReturnValueOnce({ from: () => ({ where: seriesWhere }) })
		.mockReturnValueOnce({ from: () => ({ where: taxWhere }) })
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
	return { service, company, seriesWhere, taxWhere }
}

it.each([
	[{ recordOrigin: "system_issued" }, true],
	[{}, true],
	[{ recordOrigin: "system_issued", manualSerial: "PAPER-042" }, false],
])(
	"marks only a current electronic invoice for ATP-free PDF presentation: %j",
	async (fields, expected) => {
		const { service } = fixture([savedSeries({ atpNo: "SAVED-ATP" })], fields)
		const invoice = await service.get(1)
		const preview = await service.preview(1)
		const mapped = qlegalReceiptPreview(invoice, preview)
		expect(mapped.isElectronicInvoice).toBe(expected)
		expect(mapped.softwareIdentity).toBe(expected ? PRODUCT_IDENTITY : undefined)
		expect(mapped.sellerSoftwareVersion).toBe(
			expected ? PRODUCT_VERSION_LABEL : preview.softwareVersion
		)
		expect(mapped.atpNo).toBe("SAVED-ATP")
	}
)

it("prints no number for a draft that has none yet", async () => {
	const unnumbered = { primaryDocumentNo: "Draft", invoiceNo: null, receiptNo: "Draft" }
	const { service } = fixture([savedSeries()], { ...unnumbered, status: "draft" })
	const invoice = await service.get(1)
	const mapped = qlegalReceiptPreview(invoice, await service.preview(1))
	expect(mapped).toMatchObject({ isDraft: true, documentNo: "" })
})

it("keeps original-source presentation when mapping a historical source record", async () => {
	const { service } = fixture([savedSeries({ atpNo: "SOURCE-ATP" })])
	const invoice = await service.get(1)
	const preview = await service.preview(1)
	const mapped = qlegalReceiptPreview(
		{ ...invoice, recordOrigin: "historical" },
		{ ...preview, softwareVersion: "original-source-version" }
	)
	expect(mapped).toMatchObject({
		isElectronicInvoice: false,
		sellerSoftwareVersion: "original-source-version",
		atpNo: "SOURCE-ATP",
	})
	expect(mapped.softwareIdentity).toBeUndefined()
})

it("maps current electronic PDF identity without mutating the provider preview or source invoice", async () => {
	const { service } = fixture([savedSeries()])
	const invoice = Object.freeze(await service.get(1))
	const preview = Object.freeze({ ...(await service.preview(1)), softwareVersion: "stored-3.0" })
	const before = JSON.stringify({ invoice, preview })
	expect(qlegalReceiptPreview(invoice, preview)).toMatchObject({
		softwareIdentity: PRODUCT_IDENTITY,
		sellerSoftwareVersion: PRODUCT_VERSION_LABEL,
	})
	expect(JSON.stringify({ invoice, preview })).toBe(before)
})

it.each([
	{
		offlineReference: "OFF-20261128-153045123-B8D1B910CCF741CD926F52A376388E11",
		offlineCreatedAt: "2026-11-28T07:30:45.123Z",
	},
	{ offlineReference: null, offlineCreatedAt: null },
])(
	"preserves saved offline provenance separately from the issued number through preview and QLegal %j",
	async metadata => {
		const { service } = fixture([savedSeries()], metadata)
		const preview = await service.preview(1)
		expect(preview).toMatchObject(metadata)
		const invoice = await service.get(1)
		expect(qlegalReceiptPreview(invoice, preview)).toMatchObject({
			...metadata,
			documentNo: "000001",
		})
	}
)

it.each([
	["sc_pwd_20", "0.20", "exempt", "net_of_vat", "800.00", "0.00", "200.00"],
	["solo_parent_child_goods_10", "0.10", "exempt", "net_of_vat", "900.00", "0.00", "100.00"],
	["bnpc_general_5", "0.05", "discounted_vat", "retail_price", "1064.00", "114.00", "56.00"],
	["naac_20", "0.20", "preserve_original_vat", "net_of_vat", "920.00", "120.00", "200.00"],
] as const)(
	"carries the saved %s decision through preview and QLegal after configuration changes",
	async (policyCode, rate, vatTreatment, discountBasis, net, vat, discount) => {
		const recorded = calculateInvoiceAmounts({
			lines: [
				{
					quantity: "1",
					unitPrice: "1120.00",
					taxType: "vatable",
					taxRate: "0.12",
					vatInclusive: true,
					statutoryBenefit: { rate, vatTreatment, discountBasis, eligibleGrossAmount: "1120.00" },
				},
			],
		})
		const saved = recorded.lines[0]!
		const proof = [
			{
				lineNo: 1,
				description: "Synthetic reviewed item",
				...saved.benefit!,
				policyCode,
				policyVersion: "2026-11-28",
			},
		]
		const verification = {
			identityVerified: true,
			personalUseVerified: true,
			evidenceReference: "Synthetic evidence",
			verifiedById: "original-verifier",
			verifiedAt: "2026-11-28T00:00:00Z",
			policyVersion: "2026-11-28",
		}
		const { service } = fixture(
			[],
			{
				sellerVatRegistrationType: "vat",
				statutoryDiscountBreakdown: proof,
				statutoryBenefitVerification: verification,
				grossAmount: recorded.grossAmount,
				discountAmount: recorded.lineDiscount,
				vatableAmount: recorded.vatableSales,
				vatExemptAmount: recorded.vatExemptSales,
				zeroRatedAmount: "0.00",
				outputVatAmount: vat,
				netAmount: net,
				scPwdDiscount: discount,
				withholdingTax: "20.00",
				totalAmountDue: String(Number(net) - 20),
				balanceDue: net,
				lineItems: [
					{
						...saved,
						lineNo: 1,
						taxConfigId: 7,
						description: "Synthetic reviewed item",
						unit: "unit",
					},
				],
			},
			{ businessTaxRegime: "non_vat" },
			[{ id: 7, taxType: "zero_rated", rate: "0" }]
		)
		const preview = await service.preview(1)
		expect(preview.statutoryBenefitVerification).toEqual(verification)
		expect(preview.statutoryDiscountBreakdown).toEqual(proof)
		const result = qlegalReceiptPreview(await service.get(1), preview)
		expect(result).toMatchObject({
			calculationComplete: true,
			totalSalesVatInclusive: 1120,
			lessVat: 120,
			amountNetOfVat: 1000,
			statutoryDiscountAmount: Number(discount),
			outputVat: Number(vat),
			netAmount: Number(net),
			totalAmountDue: Number(net) - 20,
			statutoryDiscountBreakdown: proof,
		})
	}
)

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

it("reads each invoice footer authorization from its own field on the issuing series", async () => {
	const { service } = fixture([
		savedSeries({
			looseLeafPermitNo: "LOOSE-LEAF-123",
			looseLeafPermitIssuedAt: "2024-02-29",
			atpNo: "ATP-456",
			atpIssuedAt: "2025-03-04",
			ptuNo: "POS-789",
			dateIssued: "2026-04-05",
		}),
	])
	expect(await service.preview(1, "actor")).toMatchObject({
		looseLeafPermitNo: "LOOSE-LEAF-123",
		looseLeafPermitIssuedAt: "2024-02-29",
		atpNo: "ATP-456",
		atpIssuedAt: "2025-03-04",
		permitToUseNo: "POS-789",
		dateIssued: "2026-04-05",
		approvedInclusiveSeries: "000001 to 000100",
	})
})

it("does not borrow POS PTU, supplier, or creation dates for the new invoice footer", async () => {
	const { service } = fixture([
		savedSeries({
			atpNo: "ATP-456",
			ptuNo: "POS-789",
			dateIssued: "2026-04-05",
			createdAt: new Date("2026-04-06Z"),
		}),
	])
	expect(await service.preview(1, "actor")).toMatchObject({
		looseLeafPermitNo: "",
		looseLeafPermitIssuedAt: null,
		atpNo: "ATP-456",
		atpIssuedAt: null,
		permitToUseNo: "POS-789",
		dateIssued: "2026-04-05",
	})
})

it("does not attach orphaned loose-leaf or ATP dates to an unnamed authorization", async () => {
	const { service } = fixture([
		savedSeries({
			looseLeafPermitNo: "",
			looseLeafPermitIssuedAt: "2024-01-02",
			atpNo: " ",
			atpIssuedAt: "2025-01-02",
		}),
	])
	expect(await service.preview(1, "actor")).toMatchObject({
		looseLeafPermitIssuedAt: null,
		atpIssuedAt: null,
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

it.each(["non_vat", "out_of_scope", "vat_exempt"])(
	"retains the saved %s line snapshot without reading today's tax configuration",
	async taxType => {
		const { service, taxWhere } = fixture(
			[],
			{
				vatExemptAmount: "100.00",
				lineItems: [{ taxConfigId: 7, taxType }],
			},
			{ businessTaxRegime: "vat" },
			[{ id: 7, taxType }]
		)
		expect(await service.preview(1, "actor")).toMatchObject({
			taxTreatment: taxType,
			sellerVatRegistrationType: "vat",
			summary: { vatExemptSales: "100.00" },
		})
		expect(taxWhere).not.toHaveBeenCalled()
	}
)

it.each(["vatable", "vat_exempt", "zero_rated", "non_vat", "out_of_scope"])(
	"does not reclassify unknown zero-value VAT invoices from a current %s configuration",
	async edited => {
		const { service, taxWhere } = fixture(
			[],
			{
				sellerVatRegistrationType: "vat",
				vatableAmount: "0.00",
				vatExemptAmount: "0.00",
				zeroRatedAmount: "0.00",
				outputVatAmount: "0.00",
				lineItems: [{ taxConfigId: 7, taxType: null, vatAmount: "0.00", netAmount: "0.00" }],
			},
			{ businessTaxRegime: "vat" },
			[{ id: 7, taxType: edited }]
		)
		const preview = await service.preview(1)
		expect(preview.taxTreatment).toBeUndefined()
		expect(preview.lineItems[0].taxType).toBeNull()
		expect(taxWhere).not.toHaveBeenCalled()
	}
)

it("retains a known all-zero mixed invoice from saved line snapshots alone", async () => {
	const { service } = fixture(
		[],
		{
			sellerVatRegistrationType: "vat",
			vatableAmount: "0.00",
			vatExemptAmount: "0.00",
			zeroRatedAmount: "0.00",
			outputVatAmount: "0.00",
			lineItems: [
				{ taxConfigId: 7, taxType: "vatable", vatAmount: "0.00", netAmount: "0.00" },
				{ taxConfigId: 8, taxType: "vat_exempt", vatAmount: "0.00", netAmount: "0.00" },
			],
		},
		{ businessTaxRegime: "vat" },
		[
			{ id: 7, taxType: "non_vat" },
			{ id: 8, taxType: "non_vat" },
		]
	)
	expect((await service.preview(1)).taxTreatment).toBe("mixed")
})

it.each(["vatable", "zero_rated"] as const)(
	"keeps a positive %s sale mixed when its saved exempt companion is zero",
	async taxType => {
		const total = taxType === "vatable" ? "1120.00" : "200.00"
		const fields = {
			sellerVatRegistrationType: "vat",
			grossAmount: total,
			netAmount: total,
			vatableAmount: taxType === "vatable" ? "1000.00" : "0.00",
			outputVatAmount: taxType === "vatable" ? "120.00" : "0.00",
			zeroRatedAmount: taxType === "zero_rated" ? "200.00" : "0.00",
			vatExemptAmount: "0.00",
			lineItems: [
				{ taxConfigId: 7, taxType, quantity: "1", unitPrice: total, netAmount: total },
				{
					taxConfigId: 8,
					taxType: "vat_exempt",
					quantity: "1",
					unitPrice: "0.00",
					netAmount: "0.00",
				},
			],
		}
		const { service } = fixture([], fields, { businessTaxRegime: "vat" }, [
			{ id: 7, taxType: "non_vat" },
			{ id: 8, taxType: "non_vat" },
		])
		const preview = await service.preview(1)
		expect(preview.taxTreatment).toBe("mixed")
		expect(preview.summary).toMatchObject({
			vatableSales: fields.vatableAmount,
			outputVat: fields.outputVatAmount,
			zeroRatedSales: fields.zeroRatedAmount,
			vatExemptSales: "0.00",
			grandTotal: total,
		})
		expect(preview.lineItems.map((line: { taxType: string }) => line.taxType)).toEqual([
			taxType,
			"vat_exempt",
		])
	}
)

it.each([
	{
		totals: { vatableAmount: "100.00", outputVatAmount: "12.00" },
		expected: "vatable",
		edited: "non_vat",
	},
	{ totals: { zeroRatedAmount: "100.00" }, expected: "zero_rated", edited: "vatable" },
	{ totals: { vatExemptAmount: "100.00" }, expected: "vat_exempt", edited: "vatable" },
	{
		totals: { vatableAmount: "50.00", vatExemptAmount: "50.00" },
		expected: "mixed",
		edited: "vatable",
	},
])(
	"preserves recorded treatment $expected when a referenced tax configuration was edited to $edited",
	async ({ totals, expected, edited }) => {
		const { service } = fixture(
			[],
			{ ...totals, lineItems: [{ taxConfigId: 7 }] },
			{ businessTaxRegime: "vat" },
			[{ id: 7, taxType: edited }]
		)
		expect(await service.preview(1)).toMatchObject({ taxTreatment: expected })
	}
)

it("retains generic Non-VAT classification for legacy lines without tax snapshots", async () => {
	const { service } = fixture(
		[],
		{ vatExemptAmount: "100.00", lineItems: [{ taxConfigId: 7 }, { taxConfigId: 8 }] },
		{ businessTaxRegime: "non_vat" },
		[
			{ id: 7, taxType: "non_vat" },
			{ id: 8, taxType: "out_of_scope" },
		]
	)
	expect(await service.preview(1)).toMatchObject({ taxTreatment: "non_vat" })
})

it.each(["vat", "non_vat"])(
	"falls back to stored non-taxable amounts and seller %s registration when a tax reference is unavailable",
	async businessTaxRegime => {
		const { service } = fixture(
			[],
			{ vatExemptAmount: "100.00", lineItems: [{ taxConfigId: 7 }] },
			{ businessTaxRegime }
		)
		expect(await service.preview(1)).toMatchObject({
			taxTreatment: businessTaxRegime === "vat" ? "vat_exempt" : "non_vat",
		})
	}
)

it("uses saved mixed NON-VAT line classifications after tax configuration edits", async () => {
	const { service } = fixture(
		[],
		{
			sellerVatRegistrationType: "non_vat",
			vatableAmount: "0.00",
			vatExemptAmount: "1120.00",
			zeroRatedAmount: "0.00",
			outputVatAmount: "0.00",
			netAmount: "1120.00",
			lineItems: [
				{ taxConfigId: 7, taxType: "non_vat", vatAmount: "0.00", netAmount: "1000.00" },
				{ taxConfigId: 8, taxType: "vat_exempt", vatAmount: "0.00", netAmount: "120.00" },
			],
		},
		{ businessTaxRegime: "vat" },
		[
			{ id: 7, taxType: "vatable" },
			{ id: 8, taxType: "non_vat" },
		]
	)
	expect(await service.preview(1)).toMatchObject({
		sellerVatRegistrationType: "non_vat",
		taxTreatment: "mixed",
		summary: { nonVatSales: "1000.00", exemptSales: "120.00" },
	})
})

it("forwards each saved mixed-sale line treatment, including zero amounts and unknown legacy facts", async () => {
	const savedTypes = ["vatable", "vat_exempt", "zero_rated", "vatable", null, undefined]
	const amounts = ["1120.00", "500.00", "200.00", "0.00", "0.00", "0.00"]
	const lineItems = savedTypes.map((taxType, index) => ({
		lineNo: index + 1,
		taxConfigId: index + 1,
		taxType,
		description: `Saved line ${index + 1}`,
		unit: "unit",
		quantity: "1",
		unitPrice: amounts[index],
		netAmount: amounts[index],
		discountAmount: "0.00",
		vatAmount: index === 0 ? "120.00" : "0.00",
		vatInclusive: true,
	}))
	const { service } = fixture(
		[],
		{
			sellerVatRegistrationType: "vat",
			grossAmount: "1820.00",
			discountAmount: "0.00",
			vatableAmount: "1000.00",
			vatExemptAmount: "500.00",
			zeroRatedAmount: "200.00",
			outputVatAmount: "120.00",
			netAmount: "1820.00",
			withholdingTax: "0.00",
			lineItems,
		},
		{ businessTaxRegime: "non_vat" },
		lineItems.map(line => ({ id: line.taxConfigId, taxType: "non_vat", rate: "0" }))
	)
	const preview = await service.preview(1)
	expect(preview.lineItems.map((line: { taxType: unknown }) => line.taxType)).toEqual([
		"vatable",
		"vat_exempt",
		"zero_rated",
		"vatable",
		null,
		null,
	])
	const receipt = qlegalReceiptPreview(await service.get(1), preview)
	expect(receipt.lineItems?.map(line => line.taxType)).toEqual([
		"vatable",
		"vat_exempt",
		"zero_rated",
		"vatable",
		null,
		null,
	])
	expect(receipt.lineItems?.map(line => line.amount)).toEqual([1120, 500, 200, 0, 0, 0])
	expect(preview.summary).toMatchObject({
		vatableSales: "1000.00",
		vatExemptSales: "500.00",
		zeroRatedSales: "200.00",
		outputVat: "120.00",
		grandTotal: "1820.00",
	})
})

it("preserves recorded VAT after a legacy issuer changes to NON-VAT", async () => {
	const { service } = fixture(
		[],
		{
			vatableAmount: "1000.00",
			outputVatAmount: "120.00",
			netAmount: "1120.00",
			lineItems: [{ taxConfigId: 7 }],
		},
		{ businessTaxRegime: "non_vat" },
		[{ id: 7, taxType: "non_vat" }]
	)
	expect(await service.preview(1)).toMatchObject({
		sellerVatRegistrationType: "vat",
		taxTreatment: "vatable",
		summary: { vatableSales: "1000.00", outputVat: "120.00" },
	})
})

it.each(["vat", "non_vat"])(
	"previews the saved mixed-tax breakdown after company defaults change to %s",
	async businessTaxRegime => {
		const { service } = fixture(
			[],
			{
				sellerVatRegistrationType: "vat",
				grossAmount: "1820.00",
				vatableAmount: "1000.00",
				outputVatAmount: "120.00",
				vatExemptAmount: "500.00",
				zeroRatedAmount: "200.00",
				netAmount: "1820.00",
				lineItems: [
					{ taxConfigId: 7, taxType: "vatable", vatAmount: "120.00", netAmount: "1120.00" },
					{ taxConfigId: 8, taxType: "vat_exempt", vatAmount: "0.00", netAmount: "500.00" },
					{ taxConfigId: 9, taxType: "zero_rated", vatAmount: "0.00", netAmount: "200.00" },
				],
			},
			{ businessTaxRegime },
			[
				{ id: 7, taxType: "non_vat" },
				{ id: 8, taxType: "vatable" },
				{ id: 9, taxType: "vat_exempt" },
			]
		)
		const preview = await service.preview(1)
		expect(preview).toMatchObject({
			sellerVatRegistrationType: "vat",
			taxTreatment: "mixed",
			summary: {
				vatableSales: "1000.00",
				outputVat: "120.00",
				vatExemptSales: "500.00",
				zeroRatedSales: "200.00",
				grandTotal: "1820.00",
			},
		})
		expect(preview.summary.nonVatSales).toBeUndefined()
		expect(preview.summary.exemptSales).toBeUndefined()
	}
)

describe("saved VAT and percentage-tax exemption qualification", () => {
	const cases: Array<{
		name: string
		seller?: string | null
		lineTypes: Array<string | null>
		expected: boolean
		invoice?: Record<string, unknown>
		lineVat?: string
	}> = [
		{ name: "pure exempt", seller: "non_vat", lineTypes: ["vat_exempt"], expected: true },
		{ name: "out of scope", seller: "non_vat", lineTypes: ["out_of_scope"], expected: true },
		{
			name: "exempt and out-of-scope combination",
			seller: "non_vat",
			lineTypes: ["vat_exempt", "out_of_scope"],
			expected: true,
		},
		{
			name: "ordinary percentage-tax sale",
			seller: "non_vat",
			lineTypes: ["non_vat"],
			expected: false,
		},
		{
			name: "mixed percentage-tax and exempt sales",
			seller: "non_vat",
			lineTypes: ["non_vat", "vat_exempt"],
			expected: false,
		},
		{ name: "VAT seller's exempt sale", seller: "vat", lineTypes: ["vat_exempt"], expected: false },
		{ name: "zero-rated sale", seller: "vat", lineTypes: ["zero_rated"], expected: false },
		{ name: "missing saved seller registration", lineTypes: ["vat_exempt"], expected: false },
		{
			name: "unconfigured seller",
			seller: "unconfigured",
			lineTypes: ["vat_exempt"],
			expected: false,
		},
		{ name: "missing line classification", seller: "non_vat", lineTypes: [null], expected: false },
		{
			name: "partly unknown line classifications",
			seller: "non_vat",
			lineTypes: ["vat_exempt", null],
			expected: false,
		},
		{ name: "no saved lines", seller: "non_vat", lineTypes: [], expected: false },
		{
			name: "conflicting recorded output VAT",
			seller: "non_vat",
			lineTypes: ["vat_exempt"],
			invoice: { outputVatAmount: "12.00" },
			expected: false,
		},
		{
			name: "conflicting recorded VATable sales",
			seller: "non_vat",
			lineTypes: ["vat_exempt"],
			invoice: { vatableAmount: "100.00" },
			expected: false,
		},
		{
			name: "conflicting recorded zero-rated sales",
			seller: "non_vat",
			lineTypes: ["vat_exempt"],
			invoice: { zeroRatedAmount: "100.00" },
			expected: false,
		},
		{
			name: "conflicting recorded line VAT",
			seller: "non_vat",
			lineTypes: ["vat_exempt"],
			lineVat: "0.01",
			expected: false,
		},
	]
	it.each(cases)("qualifies $name from saved facts: $expected", async testCase => {
		const { service } = fixture(
			[],
			{
				sellerVatRegistrationType: testCase.seller,
				grossAmount: "500.00",
				discountAmount: "0.00",
				vatableAmount: "0.00",
				vatExemptAmount: "500.00",
				zeroRatedAmount: "0.00",
				outputVatAmount: "0.00",
				netAmount: "500.00",
				withholdingTax: "0.00",
				lineItems: testCase.lineTypes.map((taxType, index) => ({
					taxConfigId: 7 + index,
					taxType,
					quantity: "1.0000",
					unitPrice: "500.00",
					discountAmount: "0.00",
					vatInclusive: false,
					vatAmount: testCase.lineVat ?? "0.00",
					netAmount: "500.00",
				})),
				...testCase.invoice,
			},
			{ businessTaxRegime: "non_vat" },
			// Current configurations deliberately disagree with saved classifications.
			testCase.lineTypes.map((_type, index) => ({ id: 7 + index, taxType: "non_vat" }))
		)
		const preview = await service.preview(1)
		expect(preview.vatAndPercentageTaxExempt).toBe(testCase.expected)
		expect(qlegalReceiptPreview(await service.get(1), preview).vatAndPercentageTaxExempt).toBe(
			testCase.expected
		)
	})
})

describe("verified saved NON-VAT sales breakdown", () => {
	function savedLine(
		taxType: string | null,
		netAmount: string,
		fields: Record<string, unknown> = {}
	) {
		return {
			taxConfigId: taxType === "non_vat" ? 7 : 8,
			taxType,
			description: taxType ?? "Unknown treatment",
			quantity: "1.0000",
			unitPrice: netAmount,
			discountAmount: "0.00",
			vatInclusive: false,
			vatAmount: "0.00",
			netAmount,
			...fields,
		}
	}
	function nonVatFixture(fields: Record<string, unknown> = {}) {
		return fixture(
			[],
			{
				sellerVatRegistrationType: "non_vat",
				grossAmount: "1120.00",
				discountAmount: "0.00",
				vatableAmount: "0.00",
				outputVatAmount: "0.00",
				vatExemptAmount: "1120.00",
				zeroRatedAmount: "0.00",
				netAmount: "1120.00",
				withholdingTax: "0.00",
				totalAmountDue: "1120.00",
				balanceDue: "1120.00",
				lineItems: [savedLine("non_vat", "1000.00"), savedLine("vat_exempt", "120.00")],
				...fields,
			},
			{ businessTaxRegime: "vat" },
			[
				{ id: 7, taxType: "vatable", rate: "0.12" },
				{ id: 8, taxType: "zero_rated", rate: "0" },
			]
		)
	}
	it("keeps SSPT 1000 and exempt 120 from saved facts after current settings change", async () => {
		const { service } = nonVatFixture()
		const preview = await service.preview(1)
		expect(preview).toMatchObject({
			sellerVatRegistrationType: "non_vat",
			vatAndPercentageTaxExempt: false,
			summary: {
				nonVatSales: "1000.00",
				exemptSales: "120.00",
				outputVat: "0.00",
				grandTotal: "1120.00",
			},
		})
		expect(qlegalReceiptPreview(await service.get(1), preview)).toMatchObject({
			nonVatSales: 1000,
			exemptSales: 120,
			netAmount: 1120,
			outputVat: 0,
		})
	})
	it("classifies recorded discounted decimal-quantity amounts before withholding or collections", async () => {
		const { service } = nonVatFixture({
			grossAmount: "1275.00",
			discountAmount: "124.84",
			vatExemptAmount: "1150.16",
			netAmount: "1150.16",
			withholdingTax: "50.16",
			totalAmountDue: "1100.00",
			balanceDue: "650.16",
			payments: [{ paymentMethod: "cash", amount: "500.00", referenceNo: "TEST-COLLECTION" }],
			lineItems: [
				savedLine("non_vat", "1012.50", {
					quantity: "1.1250",
					unitPrice: "1000.00",
					discountAmount: "112.50",
				}),
				savedLine("out_of_scope", "137.66", {
					quantity: "0.7500",
					unitPrice: "200.00",
					discountAmount: "12.34",
				}),
			],
		})
		const preview = await service.preview(1)
		expect(preview.summary).toMatchObject({
			nonVatSales: "1012.50",
			exemptSales: "137.66",
			grandTotal: "1150.16",
			withholdingTax: "50.16",
			totalAmountDue: "1100.00",
			balanceDue: "650.16",
		})
		expect(qlegalReceiptPreview(await service.get(1), preview)).toMatchObject({
			nonVatSales: 1012.5,
			exemptSales: 137.66,
			netAmount: 1150.16,
			totalAmountDue: 1100,
		})
	})
	it.each([
		{
			label: "all SSPT",
			types: ["non_vat"],
			amounts: ["1120.00"],
			net: "1120.00",
			expected: ["1120.00", "0.00"],
		},
		{
			label: "all exempt",
			types: ["vat_exempt"],
			amounts: ["1120.00"],
			net: "1120.00",
			expected: ["0.00", "1120.00"],
		},
		{
			label: "decimal cents",
			types: ["non_vat", "vat_exempt"],
			amounts: ["0.10", "0.20"],
			net: "0.30",
			expected: ["0.10", "0.20"],
		},
		{
			label: "explicit zero values",
			types: ["non_vat", "vat_exempt"],
			amounts: ["0.00", "0.00"],
			net: "0.00",
			expected: ["0.00", "0.00"],
		},
	])(
		"preserves $label as verified values, including zero buckets",
		async ({ types, amounts, net, expected }) => {
			const { service } = nonVatFixture({
				grossAmount: net,
				vatExemptAmount: net,
				netAmount: net,
				lineItems: types.map((taxType, index) => savedLine(taxType, amounts[index]!)),
			})
			const preview = await service.preview(1)
			expect([preview.summary.nonVatSales, preview.summary.exemptSales]).toEqual(expected)
		}
	)
	it.each([
		{ label: "missing saved seller", fields: { sellerVatRegistrationType: null } },
		{ label: "VAT seller", fields: { sellerVatRegistrationType: "vat" } },
		{ label: "unknown line", fields: { lineItems: [savedLine(null, "1120.00")] } },
		{ label: "VATable line", fields: { lineItems: [savedLine("vatable", "1120.00")] } },
		{
			label: "missing line VAT",
			fields: { lineItems: [savedLine("non_vat", "1120.00", { vatAmount: null })] },
		},
		{
			label: "positive line VAT",
			fields: { lineItems: [savedLine("non_vat", "1120.00", { vatAmount: "0.01" })] },
		},
		{ label: "positive header VAT", fields: { outputVatAmount: "0.01" } },
		{ label: "missing header VAT", fields: { outputVatAmount: null } },
		{ label: "mismatched recorded net", fields: { netAmount: "1119.99" } },
		{ label: "malformed recorded net", fields: { netAmount: "NaN" } },
		{ label: "no saved lines", fields: { lineItems: [] } },
	])("omits both categories for $label instead of fabricating a split", async ({ fields }) => {
		const { service } = nonVatFixture(fields)
		const preview = await service.preview(1)
		expect(preview.summary.nonVatSales).toBeUndefined()
		expect(preview.summary.exemptSales).toBeUndefined()
		const mapped = qlegalReceiptPreview(await service.get(1), preview)
		expect(mapped.nonVatSales).toBeUndefined()
		expect(mapped.exemptSales).toBeUndefined()
	})
})

describe("saved creditable withholding tax in invoice previews", () => {
	it.each([
		{
			name: "VAT-inclusive sale",
			seller: "vat",
			taxType: "vatable",
			unitPrice: "1120.00",
			discountAmount: "0.00",
			vatable: "1000.00",
			vat: "120.00",
			net: "1120.00",
			cwt: "20.00",
			due: "1100.00",
		},
		{
			name: "recorded trade-discounted sale",
			seller: "vat",
			taxType: "vatable",
			unitPrice: "1120.00",
			discountAmount: "112.00",
			vatable: "900.00",
			vat: "108.00",
			net: "1008.00",
			cwt: "18.00",
			due: "990.00",
		},
		{
			name: "recorded statutory-discounted sale",
			seller: "vat",
			taxType: "vat_exempt",
			unitPrice: "112.00",
			discountAmount: "32.00",
			vatable: "0.00",
			vat: "0.00",
			net: "80.00",
			cwt: "2.00",
			due: "78.00",
			scPwdDiscount: "20.00",
			additionalVat: "12.00",
		},
		{
			name: "NON-VAT sale with exact cent subtraction",
			seller: "non_vat",
			taxType: "non_vat",
			unitPrice: "100.30",
			discountAmount: "0.00",
			vatable: "0.00",
			vat: "0.00",
			net: "100.30",
			cwt: "2.01",
			due: "98.29",
		},
	])("deducts saved CWT once for $name after current configuration changes", async testCase => {
		const { service } = fixture(
			[],
			{
				sellerVatRegistrationType: testCase.seller,
				grossAmount: testCase.unitPrice,
				discountAmount: testCase.discountAmount,
				vatableAmount: testCase.vatable,
				outputVatAmount: testCase.vat,
				vatExemptAmount: testCase.taxType === "vatable" ? "0.00" : testCase.net,
				zeroRatedAmount: "0.00",
				netAmount: testCase.net,
				withholdingTax: testCase.cwt,
				totalAmountDue: testCase.due,
				balanceDue: testCase.net,
				scPwdDiscount: testCase.scPwdDiscount ?? "0.00",
				additionalVat: testCase.additionalVat ?? testCase.vat,
				oscaPwdIdNo: testCase.scPwdDiscount ? "SYNTHETIC-TEST-ID" : null,
				lineItems: [
					{
						taxConfigId: 7,
						taxType: testCase.taxType,
						description: "Synthetic saved sale",
						quantity: "1.0000",
						unitPrice: testCase.unitPrice,
						discountAmount: testCase.discountAmount,
						vatInclusive: true,
						vatAmount: testCase.vat,
						netAmount: testCase.net,
					},
				],
			},
			{ businessTaxRegime: testCase.seller === "vat" ? "non_vat" : "vat" },
			[{ id: 7, taxType: testCase.taxType === "vatable" ? "non_vat" : "vatable" }]
		)
		const invoice = await service.get(1)
		const preview = await service.preview(1)
		expect(preview.summary).toMatchObject({
			vatableSales: testCase.vatable,
			outputVat: testCase.vat,
			grandTotal: testCase.net,
			withholdingTax: testCase.cwt,
			totalAmountDue: testCase.due,
		})
		const before = JSON.stringify({ invoice, preview })
		expect(qlegalReceiptPreview(invoice, preview)).toMatchObject({
			vatableSales: Number(testCase.vatable),
			outputVat: Number(testCase.vat),
			netAmount: Number(testCase.net),
			withholdingTax: Number(testCase.cwt),
			totalAmountDue: Number(testCase.due),
		})
		expect(
			qlegalReceiptPreview(invoice, {
				...preview,
				summary: { ...preview.summary, totalAmountDue: "9999.99" },
			}).totalAmountDue
		).toBe(Number(testCase.due))
		expect(JSON.stringify({ invoice, preview })).toBe(before)
	})
})

describe("saved beneficiary identity preview", () => {
	it.each(BENEFICIARY_ID_TYPES)(
		"forwards saved %s ID without changing invoice tax or discounts",
		async beneficiaryIdType => {
			const { service } = fixture(
				[],
				{
					beneficiaryIdType,
					beneficiaryIdNo: "SAVED-ID",
					oscaPwdIdNo: null,
					sellerVatRegistrationType: "vat",
					grossAmount: "112.00",
					discountAmount: "0.00",
					vatableAmount: "100.00",
					vatExemptAmount: "0.00",
					zeroRatedAmount: "0.00",
					outputVatAmount: "12.00",
					netAmount: "112.00",
					withholdingTax: "0.00",
					scPwdDiscount: "0.00",
					totalAmountDue: "112.00",
					balanceDue: "112.00",
					lineItems: [
						{
							taxType: "vatable",
							quantity: "1",
							unitPrice: "112.00",
							discountAmount: "0.00",
							vatInclusive: true,
							vatAmount: "12.00",
							netAmount: "112.00",
						},
					],
				},
				{ businessTaxRegime: "non_vat" }
			)
			const preview = await service.preview(1)
			expect(preview).toMatchObject({
				beneficiaryIdType,
				beneficiaryIdNo: "SAVED-ID",
				oscaPwdIdNo: null,
			})
			expect(qlegalReceiptPreview(await service.get(1), preview)).toMatchObject({
				beneficiaryIdType,
				beneficiaryIdNo: "SAVED-ID",
				statutoryDiscountAmount: 0,
				outputVat: 12,
				totalAmountDue: 112,
			})
		}
	)
	it("retains an untyped legacy SC/PWD number without guessing its category", async () => {
		const { service } = fixture([], { oscaPwdIdNo: "LEGACY-ID" })
		const preview = await service.preview(1)
		expect(preview).toMatchObject({
			beneficiaryIdType: null,
			beneficiaryIdNo: null,
			oscaPwdIdNo: "LEGACY-ID",
		})
	})
	it.each([true, false])(
		"forwards recorded rate evidence=%s without inferring it from current configurations",
		async hasProof => {
			const proof = [
				{
					lineNo: 1,
					description: "Synthetic statutory sale",
					discountRate: "0.20",
					discountBase: "100.00",
					discountAmount: "20.00",
					vatExemptionRate: "0.12",
					vatExemptionAmount: "12.00",
				},
			]
			const { service } = fixture(
				[],
				{
					sellerVatRegistrationType: "vat",
					oscaPwdIdNo: "TEST-ID",
					statutoryDiscountBreakdown: hasProof ? proof : undefined,
					grossAmount: "112.00",
					discountAmount: "32.00",
					vatableAmount: "0.00",
					vatExemptAmount: "80.00",
					zeroRatedAmount: "0.00",
					outputVatAmount: "0.00",
					netAmount: "80.00",
					scPwdDiscount: "20.00",
					withholdingTax: "0.00",
					totalAmountDue: "80.00",
					balanceDue: "80.00",
					lineItems: [
						{
							taxConfigId: 7,
							taxType: "vat_exempt",
							quantity: "1",
							unitPrice: "112.00",
							discountAmount: "32.00",
							vatInclusive: true,
							vatAmount: "0.00",
							netAmount: "80.00",
						},
					],
				},
				{ businessTaxRegime: "non_vat" },
				[{ id: 7, taxType: "vatable", rate: "0.10" }]
			)
			const preview = await service.preview(1)
			expect(preview.statutoryDiscountBreakdown).toEqual(hasProof ? proof : null)
			expect(
				qlegalReceiptPreview(await service.get(1), preview).statutoryDiscountBreakdown
			).toEqual(hasProof ? proof : null)
		}
	)
})
