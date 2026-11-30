import { decideVoidPayments, isOwnCashSaleReceipt } from "./void-cash-sale"

const invoice = { id: 853, salesType: "cash", amountPaid: "580.00" }

describe("cash-sale void payments", () => {
	it("recognises the automatic cash-sale receipt and no other collection", () => {
		expect(
			isOwnCashSaleReceipt(invoice, {
				id: 9,
				amount: "580.00",
				paymentMethod: "cash",
				referenceNo: "AUTO-CASH-853",
				status: "posted",
				reversalJournalEntryId: null,
				notes: "Automatically recorded for Cash Sales.",
			})
		).toBe(true)
		const decision = decideVoidPayments(invoice, [
			{
				id: 9,
				amount: "580.00",
				paymentMethod: "cash",
				referenceNo: "AUTO-CASH-853",
				status: "posted",
				reversalJournalEntryId: null,
				notes: "Automatically recorded for Cash Sales.",
			},
		])
		expect(decision).toEqual({ cashReceiptIds: [9], message: null })
	})

	it("keeps a separate customer payment blocked and names it", () => {
		const decision = decideVoidPayments(invoice, [
			{
				id: 9,
				amount: "100.00",
				paymentMethod: "cash",
				referenceNo: "AUTO-CASH-853",
				status: "posted",
				reversalJournalEntryId: null,
				notes: "Automatically recorded for Cash Sales.",
			},
			{
				id: 10,
				amount: "480.00",
				paymentMethod: "bank_transfer",
				referenceNo: "OR-44",
				status: "posted",
				reversalJournalEntryId: null,
				notes: null,
			},
		])
		expect(decision.cashReceiptIds).toEqual([])
		expect(decision.message).toContain("OR-44")
		expect(decision.message).toContain("Reverse those payments in Payments")
	})

	it("still voids a posted invoice with nothing collected", () => {
		expect(decideVoidPayments({ ...invoice, amountPaid: "0.00" }, [])).toEqual({
			cashReceiptIds: [],
			message: null,
		})
	})
})
