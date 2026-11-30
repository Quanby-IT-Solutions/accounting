import { statutoryBookLines } from "./statutory-book"

const posted = {
	grossAmount: "1120.00",
	vatExemptAmount: "1000.00",
	scPwdDiscount: "200.00",
	discountAmount: "200.00",
	netAmount: "800.00",
	customerTin: "123-456-789-000",
}

describe("statutory sales book rows", () => {
	it("reads the recorded breakdown when the invoice beneficiary type was not stored", () => {
		const rows = statutoryBookLines(
			"pwd",
			[
				{
					...posted,
					transactionAt: new Date("2026-11-30T00:00:00.000Z"),
					invoiceNo: "000000000053",
					beneficiaryIdType: null,
					beneficiaryName: "PWD Beneficiary",
					beneficiaryIdNo: "PWD-53",
					breakdown: [{ beneficiaryType: "pwd", discountAmount: "200.00" }],
				},
			],
			{ from: "2026-11-30", to: "2026-11-30" }
		)
		expect(rows).toEqual([
			expect.objectContaining({
				transactionDate: "2026-11-30",
				invoiceNo: "000000000053",
				beneficiaryName: "PWD Beneficiary",
				idNo: "PWD-53",
				discount: "200.00",
				vatExemptAmount: "1000.00",
				net: "800.00",
			}),
		])
	})

	it("keeps an unmapped group payload from hiding the invoice beneficiary", () => {
		const rows = statutoryBookLines(
			"senior_citizen",
			[
				{
					...posted,
					transactionAt: "2026-11-30",
					invoiceNo: "000000000052",
					beneficiaryIdType: "senior_citizen",
					beneficiaryName: "SC Beneficiary",
					beneficiaryIdNo: "OSCA-52",
					groupAllocations: [{ classification: "not_a_benefit", discount: "1.00" }],
				},
			],
			{ from: "2026-11-01", to: "2026-11-30" }
		)
		expect(rows.map(row => row.invoiceNo)).toEqual(["000000000052"])
		expect(rows[0]?.idNo).toBe("OSCA-52")
	})

	it("maps NAAC, Solo Parent, and MOV from the discount ledger and beneficiary id", () => {
		const invoices = [
			{
				...posted,
				transactionAt: new Date("2026-11-29T16:00:00.000Z"),
				invoiceNo: "000000000054",
				salesDiscounts: [
					{
						discountType: "national_athlete_coach",
						beneficiaryName: "NAAC Beneficiary",
						beneficiaryIdNo: "PSC-54",
						amount: "200.00",
					},
				],
			},
			{
				...posted,
				scPwdDiscount: "100.00",
				transactionAt: "2026-11-30T08:00:00.000Z",
				invoiceNo: "000000000055",
				beneficiaryIdType: "solo_parent",
				beneficiaryName: "Solo Parent Beneficiary",
				beneficiaryIdNo: "SP-55",
			},
			{
				...posted,
				transactionAt: "2026-11-30",
				invoiceNo: "000000000056",
				beneficiaryIdType: "medal_of_valor_dependent",
				beneficiaryName: "MOV Dependent",
				beneficiaryIdNo: "MOV-56",
			},
		]
		expect(statutoryBookLines("national_athlete_coach", invoices).map(row => row.idNo)).toEqual([
			"PSC-54",
		])
		expect(statutoryBookLines("solo_parent", invoices)[0]).toEqual(
			expect.objectContaining({ invoiceNo: "000000000055", discount: "100.00" })
		)
		expect(statutoryBookLines("mov", invoices)[0]).toEqual(
			expect.objectContaining({ invoiceNo: "000000000056", beneficiaryName: "MOV Dependent" })
		)
	})

	it("excludes a sale whose business date is outside the period", () => {
		const rows = statutoryBookLines(
			"senior_citizen",
			[
				{
					...posted,
					transactionAt: "2026-11-30",
					invoiceNo: "000000000052",
					beneficiaryIdType: "senior_citizen",
				},
			],
			{ from: "2026-12-01", to: "2026-12-31" }
		)
		expect(rows).toEqual([])
	})
})
