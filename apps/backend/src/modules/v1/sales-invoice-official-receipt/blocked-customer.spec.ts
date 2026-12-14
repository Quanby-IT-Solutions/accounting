import { SalesInvoiceOfficialReceiptService } from "./sales-invoice-official-receipt.service"

/**
 * SET-7 AC4: a customer the phone still has cached as usable but the server
 * has since set to Blocked is refused when an invoice is saved for it, and
 * again when it is posted ("still blocks a configured company when the
 * customer is blocked", manual-invoice-lines.spec.ts). The server reads the
 * customer's current AR status; nothing the phone sends about it is trusted.
 */
function service(customer: Record<string, unknown> | null) {
	const target = Object.create(SalesInvoiceOfficialReceiptService.prototype) as any
	target.assertInvoiceScope = jest.fn().mockResolvedValue(undefined)
	target.getBranch = jest.fn().mockResolvedValue({ companyId: "company-a" })
	target.getTerminal = jest.fn().mockResolvedValue(null)
	target.getCustomer = jest.fn().mockResolvedValue(customer)
	return target as { assertCreateUpdatePreconditions(input: unknown): Promise<void> } & Record<
		string,
		any
	>
}

const chargeSale = {
	companyId: "company-a",
	branchId: 1,
	customerId: 9,
	documentType: "sales_invoice",
	salesType: "credit",
	recordOrigin: "system",
	// What a stale phone cache might send; the server ignores it.
	customerArStatus: "Good Standing",
}

describe("a Blocked customer on an invoice save (SET-7 AC4)", () => {
	it("refuses a charge sale for a customer the server has Blocked", async () => {
		const target = service({ companyId: "company-a", arStatus: "blocked", isActive: true })
		await expect(target.assertCreateUpdatePreconditions(chargeSale)).rejects.toThrow(
			"Cannot create invoice for blocked customer."
		)
		expect(target.getCustomer).toHaveBeenCalledWith(9)
	})

	it("accepts the same sale once the customer is in good standing", async () => {
		const target = service({ companyId: "company-a", arStatus: "good_standing", isActive: true })
		await expect(target.assertCreateUpdatePreconditions(chargeSale)).resolves.toBeUndefined()
	})
})
