import {
	buildReceiptDocumentMarkup,
	DEFAULT_RECEIPT_TEMPLATE,
} from "@repo/contracts/receipt-template"

import {
	CHARGE_CUSTOMER_REFUSAL,
	SalesInvoiceOfficialReceiptService,
} from "./sales-invoice-official-receipt.service"

// A cash sale may leave the buyer's name, TIN and address blank. A charge sale
// leaves a receivable, so it always names a customer.
function service(customer: Record<string, unknown> | null = null) {
	const target = Object.create(SalesInvoiceOfficialReceiptService.prototype) as any
	target.db = {}
	target.assertInvoiceScope = jest.fn().mockResolvedValue(undefined)
	target.getBranch = jest.fn().mockResolvedValue({ companyId: "company-a" })
	target.getTerminal = jest.fn().mockResolvedValue(null)
	target.getCustomer = jest.fn().mockResolvedValue(customer)
	return target
}

const sale = { companyId: "company-a", branchId: 1, documentType: "sales_invoice" }

describe("an invoice without a customer", () => {
	it("saves and posts as a cash sale", async () => {
		const target = service()
		await expect(
			target.assertCreateUpdatePreconditions({ ...sale, salesType: "cash" })
		).resolves.toBeUndefined()
		await expect(
			target.assertPostingPreconditions({ ...sale, salesType: "cash", customerId: null })
		).resolves.toBeUndefined()
		expect(target.getCustomer).not.toHaveBeenCalled()
	})

	it("is refused as a charge sale", async () => {
		const target = service()
		await expect(
			target.assertCreateUpdatePreconditions({ ...sale, salesType: "credit" })
		).rejects.toThrow(CHARGE_CUSTOMER_REFUSAL)
		await expect(
			target.assertPostingPreconditions({ ...sale, salesType: "credit", customerId: null })
		).rejects.toThrow("Posting blocked: customer is required.")
	})

	it("still refuses a named customer that no longer exists or is blocked", async () => {
		const cash = { ...sale, salesType: "cash", customerId: 9 }
		await expect(service().assertPostingPreconditions(cash)).rejects.toThrow(
			"Posting blocked: customer is required."
		)
		await expect(
			service({ companyId: "company-a", arStatus: "blocked" }).assertPostingPreconditions(cash)
		).rejects.toThrow("Posting blocked: customer is blocked.")
	})
})

it("prints a blank buyer as a dash, never as a walk-in customer", () => {
	const markup = buildReceiptDocumentMarkup(
		{
			documentNo: "00000003",
			companyId: "company-a",
			branchId: "",
			terminalId: "",
			customerName: "",
			transactionDate: "2026-12-17",
			salesType: "cash",
			description: "Service",
			quantity: 1,
			unitPrice: 1,
			grossAmount: 1,
			discountAmount: 0,
			vatableSales: 1,
			outputVat: 0,
			netAmount: 1,
		},
		DEFAULT_RECEIPT_TEMPLATE
	)
	expect(markup).toContain("<span>Registered Name</span><strong>:</strong><em>-</em>")
	expect(markup).not.toMatch(/walk-in/i)
})
