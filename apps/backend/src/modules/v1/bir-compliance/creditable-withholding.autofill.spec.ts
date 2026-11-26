import {
	aggregateCwtBookAllocations,
	type CwtBookLine,
	type CwtDirection,
	type CwtSource,
} from "@repo/contracts/bir-2307"

import {
	automaticCwtAllocations,
	knownCwtSourceRows,
	type CwtSourceTaxMapping,
} from "./creditable-withholding.autofill"

const source: CwtSource = {
	id: 1,
	reference: "SYNTHETIC-INVOICE-1",
	date: "2026-01-15",
	partyId: 4,
	partyName: "Synthetic counterparty",
	partyTin: "12345678900000",
	partyAddress: "Synthetic address",
	incomeAmount: "1000.01",
	withholdingAmount: null,
}
const mapping: CwtSourceTaxMapping = {
	sourceId: source.id,
	atc: "WC010",
	taxBase: source.incomeAmount,
	incomePayment: "Recorded consulting services",
}
function taxLine(direction: CwtDirection, extra: Partial<CwtBookLine> = {}): CwtBookLine {
	return {
		id: 9,
		entryId: 2,
		date: source.date,
		reference: "SYNTHETIC-JOURNAL-2",
		accountId: 3,
		accountCode: direction === "sales" ? "CWT-RECEIVABLE" : "EWT-PAYABLE",
		accountName:
			direction === "sales" ? "Creditable withholding receivable" : "Expanded withholding payable",
		debitAmount: direction === "sales" ? "17.13" : "0.00",
		creditAmount: direction === "purchases" ? "17.13" : "0.00",
		customerId: direction === "sales" ? source.partyId : null,
		supplierId: direction === "purchases" ? source.partyId : null,
		partyTin: source.partyTin,
		partyName: source.partyName,
		sourceId: source.id,
		...extra,
	}
}

describe("automatic Form 2307 facts without tax-rate inference", () => {
	it.each(["sales", "purchases"] as const)(
		"uses the exact linked %s withholding posting rather than the ATC's reference rate",
		direction => {
			const line = taxLine(direction)
			const result = automaticCwtAllocations([source], [line], [mapping], direction)
			expect(result.missingFacts).toEqual([])
			expect(result.allocations).toEqual([
				expect.objectContaining({
					sourceId: source.id,
					journalLineId: line.id,
					atc: "WC010",
					section: "income",
					taxBase: "1000.01",
					recognitionDate: line.date,
				}),
			])
			const rows = aggregateCwtBookAllocations(result.allocations, [line], {
				direction,
				year: 2026,
				quarter: 1,
			})
			expect(rows.incomeRows[0]).toMatchObject({
				firstMonth: "1000.01",
				secondMonth: "0.00",
				thirdMonth: "0.00",
				taxWithheld: "17.13",
			})
		}
	)

	it.each([
		["1010", "Cash"],
		["1100", "Accounts receivable"],
		["2110", "Accounts payable"],
		["1310", "Input VAT"],
		["EWT-INPUT", "Input VAT creditable withholding"],
		["EWT-OUTPUT", "Output tax expanded withholding"],
		["FWT", "Final withholding tax payable"],
		["1010", "Creditable withholding cash"],
		["1100", "EWT receivable"],
		["2110", "EWT payable"],
		["FWT-001", "Creditable withholding payable"],
	])("does not turn an unrelated account %s into actual CWT", (accountCode, accountName) => {
		const result = automaticCwtAllocations(
			[source],
			[taxLine("purchases", { accountCode, accountName })],
			[mapping],
			"purchases"
		)
		expect(result.allocations).toEqual([])
		expect(result.missingFacts.join(" ")).toMatch(/no actual posted income/)
	})

	it("requires a recorded valid ATC and reconciled base without deriving either from VAT/gross", () => {
		for (const facts of [[], [{ ...mapping, atc: null }], [{ ...mapping, atc: "WC999" }]]) {
			const result = automaticCwtAllocations([source], [taxLine("purchases")], facts, "purchases")
			expect(result.allocations).toEqual([])
			expect(result.missingFacts.join(" ")).toMatch(/verified.*ATCs/)
		}
		const mismatch = automaticCwtAllocations(
			[source],
			[taxLine("purchases")],
			[{ ...mapping, taxBase: "1000.02" }],
			"purchases"
		)
		expect(mismatch.allocations).toEqual([])
		expect(mismatch.missingFacts.join(" ")).toMatch(/do not reconcile/)
	})

	it("preserves independent full income bases for income EWT and creditable business VAT", () => {
		const lines = [
			taxLine("purchases"),
			taxLine("purchases", {
				id: 10,
				accountCode: "CWT-VAT-PAYABLE",
				accountName: "Creditable VAT withholding payable",
				creditAmount: "50.01",
			}),
		]
		const result = automaticCwtAllocations(
			[source],
			lines,
			[mapping, { ...mapping, atc: "WV010" }],
			"purchases"
		)
		expect(result.missingFacts).toEqual([])
		expect(result.allocations).toHaveLength(2)
		const rows = aggregateCwtBookAllocations(result.allocations, lines, {
			direction: "purchases",
			year: 2026,
			quarter: 1,
		})
		expect(rows.incomeRows[0]).toMatchObject({ firstMonth: "1000.01", taxWithheld: "17.13" })
		expect(rows.businessRows[0]).toMatchObject({ firstMonth: "1000.01", taxWithheld: "50.01" })
	})

	it("classifies a sales debit to standard account 1150 as creditable withholding", () => {
		const line = taxLine("sales", {
			accountCode: "1150",
			accountName: "Creditable Withholding Tax",
			debitAmount: "17.13",
			creditAmount: "0.00",
		})
		const result = automaticCwtAllocations(
			[{ ...source, withholdingAmount: "17.13" }],
			[line],
			[mapping],
			"sales"
		)
		expect(result.missingFacts).toEqual([])
		expect(result.allocations).toEqual([
			expect.objectContaining({
				sourceId: source.id,
				journalLineId: line.id,
				section: "income",
				taxBase: "1000.01",
			}),
		])
	})

	it.each(["1010", "1100", "1300", "2110"])(
		"does not mistake a renamed control %s for 100 percent CWT",
		accountCode => {
			const result = automaticCwtAllocations(
				[source],
				[
					taxLine("purchases", {
						accountCode,
						accountName: "Creditable withholding payable",
						creditAmount: source.incomeAmount,
					}),
				],
				[mapping],
				"purchases"
			)
			expect(result.allocations).toEqual([])
			expect(result.missingFacts.length).toBeGreaterThan(0)
		}
	)

	it("does not guess an allocation between multiple ATCs or multiple actual tax lines", () => {
		const facts = [
			{ ...mapping, taxBase: "500.00" },
			{ ...mapping, atc: "WC160", taxBase: "500.01" },
		]
		const atcs = automaticCwtAllocations([source], [taxLine("purchases")], facts, "purchases")
		expect(atcs.allocations).toEqual([])
		expect(atcs.missingFacts.join(" ")).toMatch(/no single recorded ATC/)
		const lines = automaticCwtAllocations(
			[source],
			[taxLine("purchases"), taxLine("purchases", { id: 10 })],
			[mapping],
			"purchases"
		)
		expect(lines.allocations).toEqual([])
		expect(lines.missingFacts.join(" ")).toMatch(/multiple actual posted/)
	})

	it("does not attach a different invoice's or unlinked manual journal's tax line", () => {
		for (const sourceId of [null, 2]) {
			const result = automaticCwtAllocations(
				[source],
				[taxLine("purchases", { sourceId })],
				[mapping],
				"purchases"
			)
			expect(result.allocations).toEqual([])
			expect(result.missingFacts.join(" ")).toMatch(/no actual posted/)
		}
	})

	it.each(["WV010", "WV020"])(
		"keeps explicitly recorded %s creditable VAT in the business section",
		atc => {
			const line = taxLine("purchases", {
				accountCode: "CWT-VAT-PAYABLE",
				accountName: "Creditable VAT withholding payable",
				creditAmount: "50.01",
			})
			const facts = [{ ...mapping, atc }]
			const result = automaticCwtAllocations([source], [line], facts, "purchases")
			expect(result.missingFacts).toEqual([])
			expect(result.allocations[0]).toMatchObject({ section: "business", atc })
			const rows = aggregateCwtBookAllocations(result.allocations, [line], {
				direction: "purchases",
				year: 2026,
				quarter: 1,
			})
			expect(rows.incomeRows).toEqual([])
			expect(rows.businessRows[0]?.taxWithheld).toBe("50.01")
			const ordinaryVat = automaticCwtAllocations(
				[source],
				[taxLine("purchases", { accountCode: "1310", accountName: "Input VAT" })],
				facts,
				"purchases"
			)
			expect(ordinaryVat.allocations).toEqual([])
			expect(ordinaryVat.missingFacts.length).toBeGreaterThan(0)
		}
	)

	it.each(["WI840", "WC840", "WI850", "WC850"])("accepts explicitly recorded later ATC %s", atc => {
		const result = automaticCwtAllocations(
			[source],
			[taxLine("purchases")],
			[{ ...mapping, atc }],
			"purchases"
		)
		expect(result.missingFacts).toEqual([])
		expect(result.allocations[0]?.atc).toBe(atc)
	})

	it("rejects invalid actual tax sides/amounts and a conflicting sales header withholding", () => {
		for (const amounts of [
			{ debitAmount: "0.00", creditAmount: "0.00" },
			{ debitAmount: "17.13", creditAmount: "17.13" },
			{ debitAmount: "1000.02", creditAmount: "0.00" },
		]) {
			const result = automaticCwtAllocations(
				[source],
				[taxLine("sales", amounts)],
				[mapping],
				"sales"
			)
			expect(result.allocations).toEqual([])
			expect(result.missingFacts.join(" ")).toMatch(/invalid tax side or amount/)
		}
		const result = automaticCwtAllocations(
			[{ ...source, withholdingAmount: "17.14" }],
			[taxLine("sales")],
			[mapping],
			"sales"
		)
		expect(result.allocations).toEqual([])
		expect(result.missingFacts.join(" ")).toMatch(/does not reconcile/)
	})

	it("shows known pre-VAT monthly bases while leaving unknown tax and ATC blank", () => {
		const missing = knownCwtSourceRows([source], [], 1)
		expect(missing).toEqual({
			incomeRows: [
				{
					incomePayment: "Recorded invoice income",
					atc: "",
					firstMonth: "1000.01",
					secondMonth: "0.00",
					thirdMonth: "0.00",
					taxWithheld: "",
				},
			],
			businessRows: [],
		})
		const known = knownCwtSourceRows([source], [mapping], 1)
		expect(known.incomeRows[0]).toMatchObject({
			atc: "WC010",
			firstMonth: "1000.01",
			taxWithheld: "",
		})
		expect(knownCwtSourceRows([], [], 1)).toEqual({ incomeRows: [], businessRows: [] })
	})

	it("retains recorded header withholding once for one unambiguous recorded ATC", () => {
		const rows = knownCwtSourceRows(
			[{ ...source, withholdingAmount: "17.13" }],
			[
				{ ...mapping, taxBase: "500.00" },
				{ ...mapping, taxBase: "500.01" },
			],
			1
		)
		expect(rows.incomeRows).toHaveLength(1)
		expect(rows.incomeRows[0]).toMatchObject({ firstMonth: "1000.01", taxWithheld: "17.13" })
	})

	it("does not distribute a recorded header amount across ambiguous or unknown ATCs", () => {
		for (const mappings of [
			[],
			[
				{ ...mapping, taxBase: "500.00" },
				{ ...mapping, atc: "WC160", taxBase: "500.01" },
			],
		]) {
			const rows = knownCwtSourceRows([{ ...source, withholdingAmount: "17.13" }], mappings, 1)
			expect([...rows.incomeRows, ...rows.businessRows].every(row => row.taxWithheld === "")).toBe(
				true
			)
		}
	})

	it("does not present a partly known group tax as the full known tax", () => {
		const rows = knownCwtSourceRows(
			[
				{ ...source, withholdingAmount: "17.13" },
				{ ...source, id: 2 },
			],
			[mapping, { ...mapping, sourceId: 2 }],
			1
		)
		expect(rows.incomeRows[0]).toMatchObject({ firstMonth: "2000.02", taxWithheld: "" })
	})
})
