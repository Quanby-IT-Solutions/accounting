import { loadSystemProviderProfile } from "@/common/provider/system-provider-profile"

import { SalesInvoiceOfficialReceiptService } from "./sales-invoice-official-receipt.service"

jest.mock("@/common/provider/system-provider-profile", () => ({
	loadSystemProviderProfile: jest.fn(),
}))

it("prints current provider identity from its table while preserving taxpayer and old company data", async () => {
	const service: any = Object.create(SalesInvoiceOfficialReceiptService.prototype)
	const company = {
		legalName: "Taxpayer Inc.",
		tradeName: "Taxpayer",
		tin: "123",
		businessAddress: "Taxpayer address",
		softwareVersion: "legacy-version",
		posSupplierTin: "legacy-supplier",
		ptuAccreditationNo: "TAXPAYER-PTU",
	}
	service.get = jest
		.fn()
		.mockResolvedValue({
			id: 1,
			companyId: "company",
			documentType: "sales_invoice",
			primaryDocumentNo: "SI-1",
			netAmount: "0",
			payments: [],
			lineItems: [],
		})
	service.getCompany = jest.fn().mockResolvedValue(company)
	service.db = { select: () => ({ from: () => ({ where: async () => [] }) }) }
	;(loadSystemProviderProfile as jest.Mock).mockResolvedValue({
		softwareVersion: "3.0",
		posSupplierName: "Provider Inc.",
		posSupplierTin: "000-000-000-000",
		posSupplierAddress: "Provider address",
		posSupplierAccreditationNo: "DUMMY-ACC",
		posSupplierAccreditationIssuedAt: new Date("2026-01-01Z"),
		posSupplierAccreditationValidUntil: new Date("2031-01-01Z"),
	})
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
