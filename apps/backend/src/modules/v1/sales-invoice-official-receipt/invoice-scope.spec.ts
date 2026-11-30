import { SalesInvoiceOfficialReceiptService } from "./sales-invoice-official-receipt.service"

jest.mock("@/modules/document-archive/document-archive.service", () => ({
	DocumentArchiveService: class {},
}))
jest.mock("@repo/db/client", () => ({ createDBClient: jest.fn(() => ({})) }))
jest.mock("@/modules/v1/accounting-engine/canonical-posting.service", () => ({
	CanonicalPostingService: class {},
}))
jest.mock("@/modules/v1/payments/payments.service", () => ({ PaymentsService: class {} }))

describe("invoice issuing scope", () => {
	it.each([
		["goods_only", "sales_invoice", true],
		["goods_only", "service_invoice", false],
		["services_only", "sales_invoice", false],
		["services_only", "service_invoice", true],
		["goods_and_services", "sales_invoice", true],
		["goods_and_services", "service_invoice", true],
		["goods_and_services", "commercial_invoice", true],
		["goods_only", "commercial_invoice", true],
		["services_only", "commercial_invoice", false],
	])("%s allows %s: %s", async (scope, type, allowed) => {
		const service = new SalesInvoiceOfficialReceiptService(
			{} as never,
			{} as never,
			{ captureInvoice: jest.fn() } as never
		)
		jest.spyOn(service as any, "getCompany").mockResolvedValue({ issuingScope: scope })
		const result = service.assertInvoiceScope("company", type as string)
		if (allowed) await expect(result).resolves.toBeUndefined()
		else await expect(result).rejects.toThrow("Your company issues")
	})
})
