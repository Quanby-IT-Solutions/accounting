import express from "express"

import { buildSalesSummary } from "./sales-summary"
import { postedInvoiceSelect } from "./sales-summary.service"
import { statutoryBookLines } from "./statutory-book"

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

	it("reads every statutory discount on 2026-12-01 and keeps that day as one Z reading", () => {
		const day = "2026-12-01"
		const invoices = [
			invoice({
				invoiceNo: "000000000052",
				transactionAt: day,
				beneficiaryIdType: "senior_citizen",
			}),
			invoice({
				invoiceNo: "000000000053",
				transactionAt: day,
				beneficiaryIdType: null,
				breakdown: [{ beneficiaryType: "pwd", discountAmount: "200.00" }],
			}),
			invoice({
				invoiceNo: "000000000054",
				transactionAt: day,
				beneficiaryIdType: "national_athlete_coach",
				vatableAmount: "1000.00",
				vatExemptAmount: "0.00",
				outputVatAmount: "120.00",
			}),
			invoice({
				invoiceNo: "000000000055",
				transactionAt: day,
				beneficiaryIdType: "solo_parent",
				scPwdDiscount: "100.00",
			}),
			invoice({
				invoiceNo: "000000000056",
				transactionAt: day,
				beneficiaryIdType: "medal_of_valor_dependent",
			}),
		]
		expect(statutoryBookLines("senior_citizen", invoices, { from: day, to: day })).toHaveLength(1)
		expect(statutoryBookLines("pwd", invoices, { from: day, to: day })).toHaveLength(1)
		expect(
			statutoryBookLines("national_athlete_coach", invoices, { from: day, to: day })
		).toHaveLength(1)
		expect(statutoryBookLines("solo_parent", invoices, { from: day, to: day })).toHaveLength(1)
		expect(statutoryBookLines("mov", invoices, { from: day, to: day })).toHaveLength(1)
		const reading = buildSalesSummary({ from: day, to: day, invoices })
		expect(reading.beginningSiNo).toBe("000000000052")
		expect(reading.endingSiNo).toBe("000000000056")
		expect(reading.transactionCount).toBe(5)
		expect(reading.seniorCitizenDiscount).toBe("200.00")
		expect(reading.pwdDiscount).toBe("200.00")
		expect(reading.naacDiscount).toBe("200.00")
		expect(reading.soloParentDiscount).toBe("100.00")
		expect(reading.movDiscount).toBe("200.00")
	})

	it("builds a select that skips columns the staging table does not have", () => {
		const sqlText = postedInvoiceSelect(
			new Set([
				"id",
				"transaction_date",
				"invoice_no",
				"status",
				"series_branch_code",
				"series_number",
			]),
			new Set(["tin"])
		)
		expect(sqlText).toContain('sales_invoice."invoice_no" AS "invoiceNo"')
		expect(sqlText).toContain('NULL AS "statutoryDiscountBreakdown"')
		expect(sqlText).not.toContain("series_branch_code")
		expect(sqlText).not.toContain("series_number")
		expect(sqlText).toContain('customers.tin AS "customerTin"')
	})

	it("does not let the reading id route capture the sales summary URL", async () => {
		const app = express()
		app.get("/api/v1/x-readings/:id", (_req, res) => {
			res.json({ route: "id" })
		})
		app.get("/api/v1/x-readings/summary/current", (req, res) => {
			res.json({ route: "summary", query: req.query })
		})
		const server = app.listen(0)
		try {
			const port = (server.address() as { port: number }).port
			const response = await fetch(
				`http://127.0.0.1:${port}/api/v1/x-readings/summary/current?from=2026-12-01&to=2026-12-01`
			)
			await expect(response.json()).resolves.toEqual({
				route: "summary",
				query: { from: "2026-12-01", to: "2026-12-01" },
			})
		} finally {
			await new Promise<void>((resolve, reject) =>
				server.close(error => (error ? reject(error) : resolve()))
			)
		}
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
