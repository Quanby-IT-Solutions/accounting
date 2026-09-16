import { BadRequestException } from "@nestjs/common"

import { SalesInvoiceOfficialReceiptService } from "./sales-invoice-official-receipt.service"

describe("accounting invoice saving", () => {
	const input = {
		companyId: "company-a",
		customerId: 1,
		documentType: "service_invoice",
		salesType: "cash",
		lineItems: [],
	}
	function service() {
		return Object.create(SalesInvoiceOfficialReceiptService.prototype) as any
	}
	it("does not require POS records, but still verifies customer ownership", async () => {
		const target = service()
		target.assertInvoiceScope = jest.fn()
		target.getBranch = jest.fn()
		target.getTerminal = jest.fn()
		target.getCustomer = jest
			.fn()
			.mockResolvedValue({ companyId: "company-a", arStatus: "good_standing" })
		await target.assertCreateUpdatePreconditions(input)
		expect(target.getBranch).not.toHaveBeenCalled()
		expect(target.getTerminal).not.toHaveBeenCalled()
		target.getCustomer.mockResolvedValue({ companyId: "company-b" })
		await expect(target.assertCreateUpdatePreconditions(input)).rejects.toThrow(
			"Customer does not belong"
		)
	})
	it("returns the already-saved invoice when cash posting is blocked", async () => {
		const target = service()
		target.assertCompany = jest.fn()
		target.assertCreateUpdatePreconditions = jest.fn()
		target.computeTotals = jest.fn().mockResolvedValue({})
		target.db = { transaction: jest.fn().mockResolvedValue({ id: 42 }) }
		target.post = jest
			.fn()
			.mockRejectedValue(
				new BadRequestException(
					"Posting blocked: active account 1100 is required for accounts receivable."
				)
			)
		target.get = jest.fn().mockResolvedValue({ id: 42, invoiceNo: "5000001", status: "draft" })
		const result = await target.create(input, {}, "user-a")
		expect(result.id).toBe(42)
		expect(result.invoiceNo).toBe("5000001")
		expect(result.postingError).toContain("account 1100")
		expect(target.db.transaction).toHaveBeenCalledTimes(1)
	})
})
