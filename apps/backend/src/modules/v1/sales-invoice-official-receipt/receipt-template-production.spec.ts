import { loadSystemProviderProfile } from "@/common/provider/system-provider-profile"

import { SalesInvoiceOfficialReceiptService } from "./sales-invoice-official-receipt.service"

jest.mock("@/common/provider/system-provider-profile", () => ({
	loadSystemProviderProfile: jest.fn(),
}))

function serviceFixture() {
	return Object.create(
		SalesInvoiceOfficialReceiptService.prototype
	) as SalesInvoiceOfficialReceiptService
}

describe("client invoice template identity", () => {
	it.each(["PENDING:private-company-id", "TMP-private-company-id"])(
		"leaves skipped company identity blank without exposing %s",
		tin => {
			const service = serviceFixture()
			const company = {
				id: "private-company",
				legalName: "",
				tradeName: "",
				tin,
				businessAddress: "",
			}
			const result = (service as any).mapReceiptTemplate(null, company, "vat_invoice")
			expect(result).toMatchObject({
				id: null,
				brandName: "",
				brandSubtitle: "",
				logoUrl: "",
				logoAlt: "",
				sellerRegisteredName: "",
				sellerTin: "",
				sellerAddress: "",
			})
			expect(company.tin).toBe(tin)
		}
	)
	it("hides a previously copied internal TIN and preserves real custom template details", () => {
		const service = serviceFixture()
		const template = {
			id: 1,
			companyId: "company-a",
			templateType: "vat_invoice",
			brandName: "Cedar Retail",
			brandSubtitle: "Registered branch",
			logoUrl: "https://assets.example/cedar.png",
			logoAlt: "Cedar Retail logo",
			sellerRegisteredName: "Cedar Retail Ltd.",
			sellerTin: "PENDING:old-draft-id",
			sellerAddress: "81 Cedar Street",
		}
		const result = (service as any).mapReceiptTemplate(
			template,
			{ id: "company-a", tin: "815-234-567-890" },
			"vat_invoice"
		)
		expect(result).toMatchObject({ ...template, sellerTin: "815-234-567-890" })
		expect(template.sellerTin).toBe("PENDING:old-draft-id")
		const realTin = { ...template, sellerTin: "815-234-567-890" }
		expect((service as any).mapReceiptTemplate(realTin, {}, "vat_invoice").sellerTin).toBe(
			realTin.sellerTin
		)
	})
	it("does not save fabricated taxpayer identity when template values are blank", async () => {
		const service = serviceFixture()
		const company = { id: "company-a", tin: "PENDING:company-a" }
		jest.spyOn(service as any, "getCompany").mockResolvedValue(company)
		const values = jest.fn((input: Record<string, unknown>) => ({
			returning: async () => [{ id: 1, ...input }],
		}))
		Object.defineProperty(service, "db", {
			value: {
				select: () => ({ from: () => ({ where: () => ({ limit: async () => [] }) }) }),
				insert: () => ({ values }),
			},
		})
		const result = await service.updateTemplate({
			companyId: "company-a",
			templateType: "vat_invoice",
			brandName: " ",
			brandSubtitle: "",
			logoUrl: "",
			logoAlt: "",
			sellerRegisteredName: "",
			sellerTin: "PENDING:company-a",
			sellerAddress: "",
			documentTitle: "Invoice",
			accentColor: "#204888",
			footerHtml: "",
			showVatBreakdown: true,
			showDraftBadge: true,
		})
		expect(values).toHaveBeenCalledWith(
			expect.objectContaining({
				brandName: "",
				sellerRegisteredName: "",
				sellerTin: "",
				sellerAddress: "",
			})
		)
		expect(result.brandName).toBe("")
	})
	it("keeps internal company TIN out of previews without changing the stored invoice or profile", async () => {
		const service: any = serviceFixture()
		const invoice = {
			id: 1,
			companyId: "company-a",
			documentType: "sales_invoice",
			primaryDocumentNo: "SI-1",
			netAmount: "0",
			payments: [],
			lineItems: [],
		}
		const company = { id: "company-a", tin: "TMP-company-a" }
		service.get = jest.fn().mockResolvedValue(invoice)
		service.getCompany = jest.fn().mockResolvedValue(company)
		service.db = { select: () => ({ from: () => ({ where: async () => [] }) }) }
		jest.mocked(loadSystemProviderProfile).mockResolvedValue({
			softwareName: "Provider",
			softwareVersion: "1.0",
			posSupplierName: "Provider Ltd.",
			posSupplierTin: "000-000-000-000",
			posSupplierAddress: "Provider address",
			posSupplierAccreditationNo: "Provider accreditation",
			posSupplierAccreditationIssuedAt: new Date("2026-01-01Z"),
			posSupplierAccreditationValidUntil: new Date("2031-01-01Z"),
			complianceNotes: "Provider notes",
		})
		expect((await service.preview(1)).tin).toBe("")
		expect(company.tin).toBe("TMP-company-a")
		expect(invoice.primaryDocumentNo).toBe("SI-1")
	})
})
