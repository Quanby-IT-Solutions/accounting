import { invoiceCashPaid } from "../sales-invoice-official-receipt/invoice-detail-fields"

// Release 2 QA (F2): Paid is the cash collected, without withholding settled.
describe("invoiceCashPaid", () => {
	it("is the cash of an auto-recorded cash sale with withholding", () => {
		// 1,120.00 invoice, 10.00 withholding: cash 1,110.00 plus 10.00 settled.
		expect(invoiceCashPaid([{ amount: "1110.00" }])).toBe("1110.00")
	})

	it("sums receipts and takes refund entries off", () => {
		expect(
			invoiceCashPaid([{ amount: "500.25" }, { amount: "400.10" }, { amount: "-100.35" }])
		).toBe("800.00")
	})

	it("is zero with no payments and never negative", () => {
		expect(invoiceCashPaid([])).toBe("0.00")
		expect(invoiceCashPaid([{ amount: "-5.00" }])).toBe("0.00")
	})
})
