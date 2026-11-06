import {
	effectiveInvoiceAmount,
	formatMoneyCents,
	recordedMoneyCents,
	type RecordedInvoiceRefund,
	type RecordedInvoiceReturn,
} from "./effective-invoice-amount"

const date = new Date("2025-01-02T00:00:00Z")
const returned = (overrides: Partial<RecordedInvoiceReturn> = {}): RecordedInvoiceReturn => ({
	returnAmount: "40.00",
	linkedRefundId: null,
	returnedAt: date,
	reversalJournalEntryId: 11,
	...overrides,
})
const refunded = (overrides: Partial<RecordedInvoiceRefund> = {}): RecordedInvoiceRefund => ({
	id: 10,
	refundAmount: "20.00",
	refundedAt: date,
	reversalJournalEntryId: 12,
	...overrides,
})
const result = (
	net: string,
	returns: RecordedInvoiceReturn[] = [],
	refunds: RecordedInvoiceRefund[] = []
) => {
	const amounts = effectiveInvoiceAmount(net, returns, refunds)
	return {
		adjustment: formatMoneyCents(amounts.adjustmentCents),
		effective: formatMoneyCents(amounts.effectiveCents),
	}
}

describe("shared recorded effective invoice amount", () => {
	it("keeps the recorded invoice net without assuming collection or tax changes", () => {
		expect(result("1120.00")).toEqual({ adjustment: "0.00", effective: "1120.00" })
	})
	it("counts a posted return and its linked cash settlement only once", () => {
		expect(
			result("100.00", [returned({ linkedRefundId: 10 })], [refunded({ refundAmount: "40.00" })])
		).toEqual({ adjustment: "40.00", effective: "60.00" })
	})
	it.each([
		{ returnedAt: new Date(0) },
		{ returnedAt: null },
		{ returnedAt: new Date(-1) },
		{ reversalJournalEntryId: null },
		{ reason: " [rejected] invalid request" },
	])(
		"does not let an unposted/rejected return suppress a standalone posted refund: %p",
		overrides => {
			expect(
				result("100.00", [returned({ ...overrides, linkedRefundId: 10 })], [refunded()])
			).toEqual({ adjustment: "20.00", effective: "80.00" })
		}
	)
	it("ignores pending/rejected refunds and a pending return without guessing future postings", () => {
		expect(
			result(
				"100.00",
				[returned({ returnedAt: new Date(0) })],
				[
					refunded({ refundedAt: new Date(0) }),
					refunded({ id: 20, reversalJournalEntryId: null }),
					refunded({ id: 30, reason: "[REJECTED]" }),
				]
			)
		).toEqual({ adjustment: "0.00", effective: "100.00" })
	})
	it("combines independent posted returns and refunds, clamps negative adjustments and never creates a negative effective sale", () => {
		expect(result("100.00", [returned()], [refunded()])).toEqual({
			adjustment: "60.00",
			effective: "40.00",
		})
		expect(
			result(
				"100.00",
				[returned({ returnAmount: "-10.00" })],
				[refunded({ refundAmount: "-20.00" })]
			)
		).toEqual({ adjustment: "0.00", effective: "100.00" })
		expect(result("10.00", [returned()])).toEqual({ adjustment: "40.00", effective: "0.00" })
	})
	it("preserves exact persisted cents for fractional and largest numeric(16,2) values", () => {
		expect(
			result("0.30", [returned({ returnAmount: "0.10" })], [refunded({ refundAmount: "0.20" })])
		).toEqual({ adjustment: "0.30", effective: "0.00" })
		expect(result("99999999999999.99", [returned({ returnAmount: "0.01" })])).toEqual({
			adjustment: "0.01",
			effective: "99999999999999.98",
		})
		expect(formatMoneyCents(recordedMoneyCents("-1.01"))).toBe("-1.01")
	})
	it("does not mutate caller-owned adjustment snapshots", () => {
		const returns = [returned({ linkedRefundId: 10 })],
			refunds = [refunded()]
		const before = structuredClone({ returns, refunds })
		effectiveInvoiceAmount("100.00", returns, refunds)
		expect({ returns, refunds }).toEqual(before)
	})
	it.each(["NaN", "1.005", "1e3", ""])(
		"rejects money that cannot represent an exact stored cent amount: %s",
		amount => {
			expect(() => recordedMoneyCents(amount)).toThrow(RangeError)
		}
	)
})
