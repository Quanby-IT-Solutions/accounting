import {
	CASH_ONLY_CHARGE_REFUSAL,
	SalesInvoiceOfficialReceiptService,
} from "./sales-invoice-official-receipt.service"

/**
 * INV-7 AC2: a charge sale leaves a receivable, so the server refuses one for
 * a customer it has as Cash Only, on save, create and preview (they share
 * `assertCreateUpdatePreconditions`). A cash sale for the same customer, a
 * charge for a customer in good standing or on the watchlist, and a
 * historical record are unchanged. The server reads the customer's current
 * AR status; nothing the phone sends about it is trusted.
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

const customer = (arStatus: string) => ({ companyId: "company-a", arStatus, isActive: true })

const chargeSale = {
	companyId: "company-a",
	branchId: 1,
	customerId: 9,
	documentType: "sales_invoice",
	salesType: "credit",
	dueDate: "2027-01-10",
	terms: "Net 30",
	recordOrigin: "system",
	// What a stale phone cache might send; the server ignores it.
	customerArStatus: "Good Standing",
}

describe("a charge sale for a Cash Only customer (INV-7 AC2)", () => {
	it("is refused with the server's reason", async () => {
		const target = service(customer("cash_only"))
		await expect(target.assertCreateUpdatePreconditions(chargeSale)).rejects.toThrow(
			CASH_ONLY_CHARGE_REFUSAL
		)
		expect(target.getCustomer).toHaveBeenCalledWith(9)
	})

	it("a cash sale for the same customer is accepted", async () => {
		const target = service(customer("cash_only"))
		await expect(
			target.assertCreateUpdatePreconditions({ ...chargeSale, salesType: "cash" })
		).resolves.toBeUndefined()
	})

	it.each(["good_standing", "watchlist"])(
		"a charge for a %s customer is accepted",
		async status => {
			const target = service(customer(status))
			await expect(target.assertCreateUpdatePreconditions(chargeSale)).resolves.toBeUndefined()
		}
	)

	it("a Blocked customer keeps the blocked refusal", async () => {
		const target = service(customer("blocked"))
		await expect(target.assertCreateUpdatePreconditions(chargeSale)).rejects.toThrow(
			"Cannot create invoice for blocked customer."
		)
	})

	it("a historical record copies a sale that already happened and is not refused", async () => {
		const target = service(customer("cash_only"))
		await expect(
			target.assertCreateUpdatePreconditions({ ...chargeSale, recordOrigin: "historical" })
		).resolves.toBeUndefined()
	})
})
