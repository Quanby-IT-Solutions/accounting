import { requireCompanyActor } from "@/common/security/actor-policy"

import { SalesInvoiceOfficialReceiptService } from "./sales-invoice-official-receipt.service"

jest.mock("@/modules/document-archive/document-archive.service", () => ({
	DocumentArchiveService: class {},
}))
jest.mock("@repo/db/client", () => ({ createDBClient: jest.fn(() => ({})) }))
jest.mock("@/common/security/actor-policy", () => ({ requireCompanyActor: jest.fn() }))
jest.mock("@/modules/v1/accounting-engine/canonical-posting.service", () => ({
	CanonicalPostingService: class {},
}))
jest.mock("@/modules/v1/payments/payments.service", () => ({ PaymentsService: class {} }))

// Encoded regression fixture for a retired generated value; never a UI default.
const retiredAddress = Buffer.from(
	"556e69742031323031204f7274696761732043656e7465722c20506173696720436974792c204d6574726f204d616e696c61",
	"hex"
).toString("utf8")

describe("receipt template company access", () => {
	function fixture(companyId: string | null) {
		jest.mocked(requireCompanyActor).mockImplementation(async () => {
			if (!companyId) throw new Error("A company assignment is required")
			return { id: "actor", companyId } as never
		})
		const service = new SalesInvoiceOfficialReceiptService(
			{} as never,
			{} as never,
			{ captureInvoice: jest.fn() } as never
		)
		const query = {
			from: jest.fn().mockReturnThis(),
			where: jest.fn().mockReturnThis(),
			limit: jest.fn().mockResolvedValue([{ companyId }]),
		}
		Object.defineProperty(service, "db", { value: { select: () => query } })
		const company = jest.spyOn(service as any, "getCompany").mockResolvedValue({
			id: "own-company",
			legalName: "Own Company",
			tradeName: "Own",
			tin: "123",
			businessAddress: "Own address",
		})
		return { service, query, company }
	}
	it("rejects reads and writes for another company before loading its data", async () => {
		const { service, company } = fixture("own-company")
		await expect(service.getTemplate("other-company", "vat_invoice", "actor")).rejects.toThrow(
			"company workspace"
		)
		await expect(
			service.updateTemplate({ companyId: "other-company" } as never, "actor")
		).rejects.toThrow("company workspace")
		expect(company).not.toHaveBeenCalled()
	})
	it("does not fall back to demo data for an unassigned account", async () => {
		const { service, company } = fixture(null)
		await expect(
			service.getTemplate("quanby-company-demo", "vat_invoice", "actor")
		).rejects.toThrow("company assignment")
		expect(company).not.toHaveBeenCalled()
	})
	it("loads the assigned company's profile when no template has been saved", async () => {
		const { service, query } = fixture("own-company")
		query.limit.mockResolvedValueOnce([])
		const result = await service.getTemplate("own-company", "vat_invoice", "actor")
		expect(result.companyId).toBe("own-company")
		expect(result.sellerRegisteredName).toBe("Own Company")
	})
	it("replaces historical demo identity with the actual company and keeps empty profiles neutral", () => {
		const { service } = fixture("own-company")
		const company = {
			id: "own-company",
			legalName: "Cedar Company",
			tradeName: "Cedar",
			tin: "815-234-567-890",
			businessAddress: "81 Test Street",
		}
		const map = (service as any).mapReceiptTemplate.bind(service)
		const legacy = map(
			{
				companyId: "own-company",
				templateType: "vat_invoice",
				brandName: "Quanby",
				sellerRegisteredName: "Quanby Solutions Inc.",
				sellerTin: "000-000-000-000",
				sellerAddress: retiredAddress,
			},
			company,
			"vat_invoice"
		)
		expect(legacy.sellerRegisteredName).toBe("Cedar Company")
		expect(legacy.sellerTin).toBe(company.tin)
		expect(legacy.sellerAddress).toBe(company.businessAddress)
		const blank = map(null, { id: "blank" }, "vat_invoice")
		expect(blank.sellerRegisteredName).toBe("")
		expect(blank.logoUrl).toBe("")
	})
	it.each(["saved", "unsaved", "case-varied"])(
		"returns a blank address for %s templates when the company retains the historical demo address",
		state => {
			const { service } = fixture("own-company")
			const legacyAddress =
				state === "case-varied" ? `  ${retiredAddress.toUpperCase()}  ` : retiredAddress
			const map = (service as any).mapReceiptTemplate.bind(service)
			const result = map(
				state === "saved"
					? {
							companyId: "own-company",
							templateType: "vat_invoice",
							sellerAddress: legacyAddress,
						}
					: null,
				{ id: "own-company", businessAddress: legacyAddress },
				"vat_invoice"
			)
			expect(result.sellerAddress).toBe("")
		}
	)
	it("preserves custom company and saved template addresses", () => {
		const { service } = fixture("own-company")
		const company = { id: "own-company", businessAddress: "81 Acacia Street" }
		const map = (service as any).mapReceiptTemplate.bind(service)
		expect(map(null, company, "vat_invoice").sellerAddress).toBe(company.businessAddress)
		expect(
			map(
				{
					companyId: "own-company",
					templateType: "vat_invoice",
					sellerAddress: "42 Cedar Avenue",
				},
				company,
				"vat_invoice"
			).sellerAddress
		).toBe("42 Cedar Avenue")
	})
})
