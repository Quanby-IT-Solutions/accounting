import { buildSalesSummary } from "./sales-summary"

function invoice(
	partial: Partial<Parameters<typeof buildSalesSummary>[0]["invoices"][number]> & {
		invoiceNo: string
		status?: string
	}
) {
	return {
		transactionAt: "2026-11-30",
		status: "posted",
		grossAmount: "1120.00",
		vatableAmount: "0.00",
		vatExemptAmount: "1000.00",
		zeroRatedAmount: "0.00",
		outputVatAmount: "0.00",
		netAmount: "800.00",
		scPwdDiscount: "200.00",
		discountAmount: "200.00",
		...partial,
	}
}

describe("sales summary readings", () => {
	it("summarizes one business day and carries the accumulated grand total", () => {
		const summary = buildSalesSummary({
			from: "2026-11-30",
			to: "2026-11-30",
			invoices: [
				invoice({
					invoiceNo: "000000000040",
					transactionAt: "2026-11-29",
					beneficiaryIdType: "senior_citizen",
					grossAmount: "112.00",
					vatExemptAmount: "100.00",
					netAmount: "80.00",
					scPwdDiscount: "20.00",
				}),
				invoice({
					invoiceNo: "000000000052",
					beneficiaryIdType: "senior_citizen",
				}),
				invoice({
					invoiceNo: "000000000053",
					beneficiaryIdType: null,
					breakdown: [{ beneficiaryType: "pwd", discountAmount: "200.00" }],
				}),
				invoice({
					invoiceNo: "000000000054",
					vatableAmount: "1000.00",
					vatExemptAmount: "0.00",
					outputVatAmount: "120.00",
					grossAmount: "1120.00",
					netAmount: "920.00",
					scPwdDiscount: "200.00",
					salesDiscounts: [
						{ discountType: "national_athlete_coach", amount: "200.00", beneficiaryName: "NAAC" },
					],
				}),
				invoice({
					invoiceNo: "000000000055",
					beneficiaryIdType: "solo_parent",
					scPwdDiscount: "100.00",
					netAmount: "900.00",
				}),
				invoice({
					invoiceNo: "000000000056",
					beneficiaryIdType: "medal_of_valor_awardee",
				}),
				invoice({
					invoiceNo: "000000000057",
					status: "voided",
					grossAmount: "500.00",
					netAmount: "500.00",
					scPwdDiscount: "0.00",
				}),
				invoice({
					invoiceNo: "000000000010",
					status: "draft",
					grossAmount: "999.00",
					netAmount: "999.00",
				}),
			],
			adjustments: [
				{ kind: "return", at: "2026-11-30", amount: "50.00" },
				{ kind: "refund", at: "2026-11-30", amount: "50.00" },
				{ kind: "return", at: "2026-11-29", amount: "10.00" },
			],
		})

		expect(summary.beginningSiNo).toBe("000000000052")
		expect(summary.endingSiNo).toBe("000000000056")
		expect(summary.transactionCount).toBe(5)
		expect(summary.voids).toBe("500.00")
		expect(summary.returns).toBe("50.00")
		expect(summary.refunds).toBe("50.00")
		expect(summary.seniorCitizenDiscount).toBe("200.00")
		expect(summary.pwdDiscount).toBe("200.00")
		expect(summary.naacDiscount).toBe("200.00")
		expect(summary.soloParentDiscount).toBe("100.00")
		expect(summary.movDiscount).toBe("200.00")
		expect(summary.vatableSales).toBe("1000.00")
		expect(summary.outputVat).toBe("120.00")
		expect(summary.vatExemptSales).toBe("4000.00")
		expect(summary.grossSales).toBe("5600.00")
		// 800+800+920+900+800 = 4220, less the day's 50 return.
		expect(summary.netSales).toBe("4170.00")
		// Prior 80 plus 4220, less returns of 10 and 50.
		expect(summary.accumulatedGrandTotal).toBe("4240.00")
	})

	it("keeps a prior day in the grand total and out of that day's sales", () => {
		const summary = buildSalesSummary({
			from: "2026-12-01",
			to: "2026-12-01",
			invoices: [
				invoice({
					invoiceNo: "000000000052",
					transactionAt: new Date("2026-11-30T00:00:00.000Z"),
					beneficiaryIdType: "senior_citizen",
				}),
			],
		})
		expect(summary.transactionCount).toBe(0)
		expect(summary.grossSales).toBe("0.00")
		expect(summary.beginningSiNo).toBeNull()
		expect(summary.accumulatedGrandTotal).toBe("800.00")
	})
})
