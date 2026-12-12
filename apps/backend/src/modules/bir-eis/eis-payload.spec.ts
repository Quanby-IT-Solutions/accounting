import { buildEisDocuments, EisPayloadError } from "./eis-payload"

export function invoiceSnapshot() {
	return {
		version: 1,
		profile: "cas-v2.1",
		invoice: {
			id: 25,
			documentNo: "000001",
			transactionDate: "2026-11-28T07:30:45.123Z",
			sellerVatRegistrationType: "vat",
			netAmount: "1120.00",
			outputVatAmount: "120.00",
			vatableAmount: "1000.00",
			vatExemptAmount: "0.00",
			zeroRatedAmount: "0.00",
			withholdingTax: "0.00",
		},
		seller: {
			tin: "123-456-789-00000",
			branchCode: "00000",
			registeredName: "Certification Test Seller",
			businessName: "Test Seller",
			email: "seller@example.test",
			address: "Test Address",
			ptuNo: "TEST-PTU",
		},
		buyer: {
			tin: "987-654-321-00000",
			name: "Certification Test Buyer",
			email: "buyer@example.test",
			address: "Test Buyer Address",
		},
		lines: [
			{
				description: "Test item",
				unit: "EA",
				quantity: "1.0000",
				taxType: "vatable",
				revenueAmount: "1000.00",
				outputVatAmount: "120.00",
				eisNetBase: "1000.00",
				eisNetDiscount: "0.00",
				eisDiscountCategory: "regular",
			},
		],
	}
}
const build = (snapshot: Record<string, unknown>) => buildEisDocuments(snapshot, "20146IT4")
const expectCode = (snapshot: Record<string, unknown>, code: string) => {
	try {
		build(snapshot)
		throw new Error("Expected a payload error")
	} catch (error) {
		expect(error).toBeInstanceOf(EisPayloadError)
		expect((error as EisPayloadError).code).toBe(code)
	}
}

describe("legacy CAS snapshot mapping (not standalone approval)", () => {
	it("sends a credit memo with negative amounts and the correction flag", () => {
		const source = invoiceSnapshot()
		source.invoice.netAmount = "-1120.00"
		source.invoice.outputVatAmount = "-120.00"
		source.invoice.vatableAmount = "-1000.00"
		source.lines[0]!.revenueAmount = "-1000.00"
		source.lines[0]!.outputVatAmount = "-120.00"
		source.lines[0]!.eisNetBase = "-1000.00"
		Object.assign(source, { documentKind: "credit_memo" })
		const [document] = build(source)
		expect(document).toMatchObject({
			CorrYN: "Y",
			VATAmt: -120,
			TotNetSalesAftDisct: -1000,
			NetAmtPay: -1120,
		})
	})
	it("still rejects a negative sales invoice", () => {
		const source = invoiceSnapshot()
		source.invoice.netAmount = "-1120.00"
		expectCode(source, "EIS_AMOUNT_INVALID")
	})
	it("preserves totals at the 1,000-line limit and rejects a 1,001st line", () => {
		const source = invoiceSnapshot()
		const unitLine = {
			...source.lines[0]!,
			revenueAmount: "1.00",
			outputVatAmount: "0.12",
			eisNetBase: "1.00",
		}
		source.lines = Array.from({ length: 1000 }, () => ({ ...unitLine }))
		const [document] = build(source)
		expect(document!.ItemList).toHaveLength(1000)
		expect(document).toMatchObject({ VATAmt: 120, TotNetSalesAftDisct: 1000, NetAmtPay: 1120 })

		source.lines.push({ ...unitLine })
		source.invoice.netAmount = "1121.12"
		source.invoice.vatableAmount = "1001.00"
		source.invoice.outputVatAmount = "120.12"
		expectCode(source, "EIS_LINES_INVALID")
	})
	it("maps the posted invoice with exact totals and stable documented 24-character IDs", () => {
		const source = invoiceSnapshot(),
			before = JSON.stringify(source)
		const [document] = build(source)
		expect(document).toMatchObject({
			CompInvoiceId: "000001",
			IssueDtm: "20261128",
			DocType: "01",
			TransClass: "01",
			VATAmt: 120,
			TotNetSalesAftDisct: 1000,
			NetAmtPay: 1120,
		})
		expect(document!.EisUniqueId).toBe("2026112820146IT40000002S")
		expect(JSON.stringify(source)).toBe(before)
		expect(build(source)).toEqual(build(source))
	})
	it("splits mixed CAS categories without changing the printed invoice number or duplicating totals", () => {
		const source = invoiceSnapshot()
		source.invoice.netAmount = "1820.00"
		source.invoice.zeroRatedAmount = "500.00"
		source.invoice.vatExemptAmount = "200.00"
		source.lines.push(
			{
				...source.lines[0]!,
				taxType: "zero_rated",
				revenueAmount: "500.00",
				outputVatAmount: "0.00",
				eisNetBase: "500.00",
			},
			{
				...source.lines[0]!,
				taxType: "vat_exempt",
				revenueAmount: "200.00",
				outputVatAmount: "0.00",
				eisNetBase: "200.00",
			}
		)
		const documents = build(source)
		expect(documents.map(d => d.TransClass)).toEqual(["01", "02", "03"])
		expect(new Set(documents.map(d => d.EisUniqueId)).size).toBe(3)
		expect(documents.every(d => d.CompInvoiceId === "000001")).toBe(true)
		expect(documents.reduce((sum, d) => sum + Number(d.NetAmtPay), 0)).toBe(1820)
	})
	it("uses Philippine issue date without replacing it with the send date", () => {
		const source = invoiceSnapshot()
		source.invoice.transactionDate = "2026-11-27T16:30:00.000Z"
		expect(build(source)[0]).toMatchObject({
			IssueDtm: "20261128",
			EisUniqueId: "2026112820146IT40000002S",
		})
	})
	it.each(["2026-02-29", "2026-02-30T14:00:00Z", "2026-11-28T07:30:45", "2026-11-27T24:00:00Z"])(
		"rejects invalid or ambiguous issuance date %s",
		transactionDate => {
			const source = invoiceSnapshot()
			source.invoice.transactionDate = transactionDate
			expectCode(source, "EIS_ISSUE_DATE_INVALID")
		}
	)
	it("preserves a valid date-only issuance field and the configured certification ID", () => {
		const source = invoiceSnapshot()
		source.invoice.transactionDate = "2024-02-29"
		expect(buildEisDocuments(source, "Ab12Cd34")[0]).toMatchObject({
			IssueDtm: "20240229",
			EisUniqueId: "20240229Ab12Cd340000002S",
		})
		expect(() => buildEisDocuments(source, "Ab12Cd3")).toThrow("EIS_PROFILE_INVALID")
	})
	it("deducts CWT once", () => {
		const source = invoiceSnapshot()
		source.invoice.withholdingTax = "100.00"
		expect(build(source)[0]).toMatchObject({
			WithholdIncome: 100,
			NetAmtPay: 1020,
			TotNetSalesAftDisct: 1000,
		})
	})
	it("puts ordinary discounts on items and preserves the net summary", () => {
		const source = invoiceSnapshot()
		Object.assign(source.invoice, {
			netAmount: "1008.00",
			outputVatAmount: "108.00",
			vatableAmount: "900.00",
		})
		Object.assign(source.lines[0]!, {
			revenueAmount: "900.00",
			outputVatAmount: "108.00",
			eisNetDiscount: "100.00",
		})
		const document = build(source)[0]!
		expect(document.ItemList).toEqual([
			expect.objectContaining({ SalesAmt: 1000, RegDscntAmt: 100, NetSales: 900 }),
		])
		expect(document).toMatchObject({
			TotNetItemSales: 900,
			TotNetSalesAftDisct: 900,
			NetAmtPay: 1008,
		})
	})
	it.each(["senior_citizen", "pwd", "solo_parent"])(
		"preserves %s statutory category and deducts it once",
		category => {
			const source = invoiceSnapshot()
			Object.assign(source.invoice, {
				netAmount: "800.00",
				outputVatAmount: "0.00",
				vatableAmount: "0.00",
				vatExemptAmount: "800.00",
			})
			Object.assign(source.lines[0]!, {
				taxType: "vat_exempt",
				revenueAmount: "800.00",
				outputVatAmount: "0.00",
				eisNetDiscount: "200.00",
				eisDiscountCategory: category,
			})
			const document = build(source)[0]!,
				discount = document.Discount as Record<string, number>
			expect(
				discount[category === "senior_citizen" ? "ScAmt" : category === "pwd" ? "PwdAmt" : "SpeAmt"]
			).toBe(200)
			expect(document).toMatchObject({
				TotNetItemSales: 1000,
				TotNetSalesAftDisct: 800,
				NetAmtPay: 800,
				VATAmt: 0,
			})
		}
	)
	it("holds unknown tax treatments and missing original discount bases instead of guessing", () => {
		const source = invoiceSnapshot()
		source.lines[0]!.taxType = "non_vat"
		expectCode(source, "EIS_TAX_CLASSIFICATION_REQUIRES_REVIEW")
		source.lines[0]!.taxType = "vatable"
		Object.assign(source.lines[0]!, { eisNetBase: null })
		expectCode(source, "EIS_LINE_BASIS_REQUIRES_REVIEW")
	})
	it("retains the recorded NAAC VAT base and original VAT after its discount", () => {
		const source = invoiceSnapshot()
		Object.assign(source.invoice, { netAmount: "920.00" })
		Object.assign(source.lines[0]!, {
			revenueAmount: "800.00",
			eisNetDiscount: "200.00",
			eisTaxSales: "1000.00",
			eisDiscountCategory: "national_athlete_coach",
		})
		expect(build(source)[0]).toMatchObject({
			TotNetItemSales: 1000,
			TotNetSalesAftDisct: 800,
			VATAmt: 120,
			NetAmtPay: 920,
			Discount: expect.objectContaining({ SpeAmt: 200 }),
		})
	})
	it("rejects unreconciled category/financial totals", () => {
		const source = invoiceSnapshot()
		source.invoice.vatableAmount = "999.99"
		expectCode(source, "EIS_TAX_SUMMARY_MISMATCH")
	})
	it("requires real seller identity and permit facts", () => {
		const source = invoiceSnapshot()
		source.seller.ptuNo = ""
		expectCode(source, "EIS_PTU_NUMBER_REQUIRED")
		source.seller.ptuNo = "TEST"
		source.seller.branchCode = "MAIN"
		expectCode(source, "EIS_SELLER_BRANCH_INVALID")
	})
	it("holds a unit cost that cannot represent the extended amount instead of sending zero", () => {
		const source = invoiceSnapshot()
		source.lines[0]!.quantity = "1000000000.0000"
		Object.assign(source.lines[0]!, {
			revenueAmount: "0.01",
			outputVatAmount: "0.00",
			eisNetBase: "0.01",
		})
		expectCode(source, "EIS_UNIT_COST_PRECISION")
	})
})
