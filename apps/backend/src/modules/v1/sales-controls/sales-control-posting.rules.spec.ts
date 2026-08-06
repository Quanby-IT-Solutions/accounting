import {
	buildDiscountPostingLines,
	buildRefundPostingLines,
	buildSalesReturnPostingLines,
	buildTenderBreakdown,
	isPendingRefundForClose,
	isPendingVoidForClose,
} from "./sales-control-posting.rules"

describe("sales control canonical posting rules", () => {
	it("balances an applied discount against receivables without double-counting its VAT impact", () => {
		expect(buildDiscountPostingLines({ amount: 112, vatImpact: 12 })).toEqual([
		{ accountCode: "4030", debit: 100, credit: 0, memo: "Sales discount" },
		{ accountCode: "2100", debit: 12, credit: 0, memo: "Output VAT adjustment" },
		{ accountCode: "1100", debit: 0, credit: 112, memo: "Reduce accounts receivable" },
	])
	})

	it("reverses an applied discount using the exact opposite canonical lines", () => {
		expect(buildDiscountPostingLines({ amount: -112, vatImpact: -12 })).toEqual([
		{ accountCode: "1100", debit: 112, credit: 0, memo: "Restore accounts receivable" },
		{ accountCode: "2100", debit: 0, credit: 12, memo: "Restore output VAT" },
		{ accountCode: "4030", debit: 0, credit: 100, memo: "Reverse sales discount" },
	])
	})

	it("posts a cash refund as a balanced sales-return and VAT reversal", () => {
		expect(buildRefundPostingLines({ amount: 112, outputVat: 12, method: "cash" })).toEqual([
		{ accountCode: "4020", debit: 100, credit: 0, memo: "Refunded sale" },
		{ accountCode: "2100", debit: 12, credit: 0, memo: "Output VAT reversal" },
		{ accountCode: "1010", debit: 0, credit: 112, memo: "Cash refund" },
	])
	})

	it("posts a restocked sales return through AR, inventory, and cost of sales", () => {
		expect(
			buildSalesReturnPostingLines({ amount: 112, outputVat: 12, restockCost: 60 })
		).toEqual([
			{ accountCode: "4020", debit: 100, credit: 0, memo: "Sales return" },
			{ accountCode: "2100", debit: 12, credit: 0, memo: "Output VAT reversal" },
			{ accountCode: "1100", debit: 0, credit: 112, memo: "Customer credit / AR reduction" },
			{ accountCode: "1300", debit: 60, credit: 0, memo: "Restore inventory" },
			{ accountCode: "5000", debit: 0, credit: 60, memo: "Reverse cost of sales" },
		])
	})

	it("reduces X/Z cash accountability for posted cash refunds and ignores reversed payments", () => {
		expect(
			buildTenderBreakdown(
				[
					{ method: "cash", amount: 500, status: "posted" },
					{ method: "cash", amount: 75, status: "refund" },
					{ method: "bank_transfer", amount: 250, status: "posted" },
				],
				[
					{ method: "cash", amount: 120, posted: true },
					{ method: "cash", amount: 999, posted: false },
				]
			)
		).toEqual({ cash: 380, bank_transfer: 250 })
	})

	it("does not let a rejected refund block Z-reading close", () => {
		expect(isPendingRefundForClose({ reason: "[REJECTED] duplicate request", refundedAt: new Date(0) })).toBe(
			false
		)
		expect(isPendingRefundForClose({ reason: "Awaiting cashier approval", refundedAt: new Date(0) })).toBe(
			true
		)
		expect(isPendingRefundForClose({ reason: "Approved refund", refundedAt: new Date() })).toBe(false)
	})

	it("does not let a rejected void block Z-reading close", () => {
		expect(
			isPendingVoidForClose({ reason: "[REJECTED] wrong invoice", reversalJournalEntryId: null })
		).toBe(false)
		expect(isPendingVoidForClose({ reason: "Awaiting approval", reversalJournalEntryId: null })).toBe(true)
		expect(isPendingVoidForClose({ reason: "Approved", reversalJournalEntryId: 99 })).toBe(false)
	})
})
