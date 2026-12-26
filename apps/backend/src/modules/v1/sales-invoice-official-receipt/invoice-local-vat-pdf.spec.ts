import { DEFAULT_RECEIPT_TEMPLATE } from "@repo/contracts/receipt-template"

import { InvoicePdfController } from "./invoice-pdf.controller"
import { renderInvoicePdf } from "./qlegal-invoice-pdf"

jest.mock("@thallesp/nestjs-better-auth", () => ({ Session: () => () => undefined }))
jest.mock("@/modules/document-archive/archive-access.service", () => ({
	ArchiveAccessService: class {},
}))
jest.mock("./qlegal-invoice-pdf", () => ({ renderInvoicePdf: jest.fn() }))

const vatOnLocalSales = {
	remittance: "buyer_goods_ecozone",
	taxableSales: "100.00",
	vatAmount: "12.00",
	grossTransactionValue: "112.00",
	amountDueToSeller: "100.00",
}
const receipt = {
	companyId: "registered-business",
	documentNo: "",
	branchId: "1",
	terminalId: "",
	customerName: "Business Buyer",
	transactionDate: "2026-12-20",
	salesType: "credit",
	documentLabel: "Sales Invoice",
	taxTreatment: "vatable",
	description: "Goods",
	quantity: 1,
	unitPrice: 112,
	grossAmount: 112,
	discountAmount: 0,
	vatableSales: 100,
	outputVat: 0,
	netAmount: 100,
	vatOnLocalSales,
	lineItems: [
		{
			description: "Goods",
			quantity: 1,
			unitPrice: 112,
			amount: 100,
			taxType: "vatable",
			vatInclusive: true,
			localSalesVatAmount: "12.00",
		},
	],
}

it.each([true, false])(
	"permits local VAT draft PDF only with an RBE profile: %s",
	async eligible => {
		const service = {
			getTemplate: jest.fn().mockResolvedValue(DEFAULT_RECEIPT_TEMPLATE),
			draftSellerIdentity: jest.fn().mockResolvedValue({ sellerVatRegistrationType: "non_vat" }),
			assertInvoiceScope: jest.fn().mockResolvedValue(undefined),
			localSalesDraftPdfAllowed: jest.fn().mockResolvedValue(eligible),
		}
		const session = { user: { id: "issuer" } } as never
		const controller = new InvoicePdfController(service as never, {} as never)
		jest.mocked(renderInvoicePdf).mockClear().mockResolvedValue(Buffer.from("test-pdf"))
		const request = controller.pdf({ receipt }, session)
		if (!eligible) {
			await expect(request).rejects.toThrow(/eligible RBE profile/)
			expect(renderInvoicePdf).not.toHaveBeenCalled()
			return
		}
		await request
		expect(service.localSalesDraftPdfAllowed).toHaveBeenCalledWith(receipt.companyId)
		expect(renderInvoicePdf).toHaveBeenCalledWith(
			expect.objectContaining({
				isDraft: true,
				vatOnLocalSales,
				lineItems: [expect.objectContaining({ localSalesVatAmount: "12.00" })],
			}),
			expect.anything(),
			expect.any(AbortSignal)
		)
	}
)
