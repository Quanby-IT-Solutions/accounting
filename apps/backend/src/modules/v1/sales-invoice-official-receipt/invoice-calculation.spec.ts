import {
	calculateInvoiceAmounts,
	calculateRecordedInvoiceSummary,
} from "../../../../../../packages/contracts/src/invoice-calculation"

const vatLine = {
	quantity: "1",
	unitPrice: "112.00",
	taxType: "vatable" as const,
	taxRate: "0.12",
	vatInclusive: true,
}

describe("shared invoice calculation", () => {
	it.each([
		[true, "112.00"],
		[false, "100.00"],
	])("charges VAT once for inclusive=%s", (vatInclusive, unitPrice) => {
		const value = calculateInvoiceAmounts({ lines: [{ ...vatLine, vatInclusive, unitPrice }] })
		expect(value).toMatchObject({
			isComplete: true,
			totalSalesVatInclusive: "112.00",
			lessVat: "12.00",
			amountNetOfVat: "100.00",
			discountBase: "0.00",
			additionalVat: "12.00",
			totalAmountDue: "112.00",
			netAmount: "112.00",
		})
	})
	it("shows the tax-base discount once for a VAT-inclusive trade discount", () => {
		const value = calculateInvoiceAmounts({
			lines: [{ ...vatLine, quantity: "2", discountAmount: "22.40" }],
		})
		expect(value).toMatchObject({
			totalSalesVatInclusive: "224.00",
			lessVat: "24.00",
			amountNetOfVat: "200.00",
			lineDiscount: "22.40",
			discountBase: "20.00",
			vatAmount: "21.60",
			totalAmountDue: "201.60",
		})
	})
	it("keeps NON-VAT selling prices and discounts without extracting VAT", () => {
		const value = calculateInvoiceAmounts({
			sellerIsNonVat: true,
			lines: [
				{
					...vatLine,
					quantity: "2",
					unitPrice: "100",
					discountAmount: "20",
					taxType: "non_vat",
					taxRate: "0",
				},
			],
		})
		expect(value).toMatchObject({
			isComplete: true,
			totalSalesVatInclusive: "200.00",
			lessVat: "0.00",
			amountNetOfVat: "200.00",
			discountBase: "20.00",
			vatAmount: "0.00",
			totalAmountDue: "180.00",
		})
	})
	it.each([
		[true, "112.00", "112.00", "12.00"],
		[false, "100.00", "100.00", "0.00"],
	])(
		"removes original VAT then applies statutory discount once, inclusive=%s",
		(vatInclusive, unitPrice, totalSalesVatInclusive, lessVat) => {
			const value = calculateInvoiceAmounts({
				statutoryDiscountEligible: true,
				lines: [
					{
						...vatLine,
						vatInclusive,
						unitPrice,
						vatExemptionRate: "0.12",
						discountAmount: "22.40",
					},
				],
			})
			expect(value).toMatchObject({
				isComplete: true,
				totalSalesVatInclusive,
				lessVat,
				amountNetOfVat: "100.00",
				discountBase: "20.00",
				scPwdDiscount: "20.00",
				additionalVat: "0.00",
				totalAmountDue: "80.00",
			})
		}
	)
	it("keeps the economic invoice amount separate from cash due after withholding", () => {
		const value = calculateInvoiceAmounts({ lines: [vatLine], withholdingTax: "2" })
		expect(value).toMatchObject({
			netAmount: "112.00",
			withholdingTax: "2.00",
			amountDue: "98.00",
			totalAmountDue: "110.00",
		})
	})
	it("rounds each line exactly before summing", () => {
		const value = calculateInvoiceAmounts({
			sellerIsNonVat: true,
			lines: Array.from({ length: 10 }, () => ({
				quantity: "0.5",
				unitPrice: "0.01",
				taxType: "non_vat",
				taxRate: "0",
			})),
		})
		expect(value.totalAmountDue).toBe("0.10")
		expect(value.lines.every(line => line.totalAmount === "0.01")).toBe(true)
	})
	it.each([undefined, "", "0", "NaN", "Infinity", "1,771,113", "-1", "2x"])(
		"leaves invalid quantity %s pending",
		quantity => {
			const value = calculateInvoiceAmounts({ lines: [{ ...vatLine, quantity }] })
			expect(value.isComplete).toBe(false)
			expect(value.totalAmountDue).toBe("")
			expect(value.errors.join(" ")).toContain("quantity")
		}
	)
	it("rejects excessive discounts, unknown VAT and withholding exceeding the base", () => {
		expect(
			calculateInvoiceAmounts({ lines: [{ ...vatLine, discountAmount: "113" }] }).isComplete
		).toBe(false)
		expect(
			calculateInvoiceAmounts({ lines: [{ ...vatLine, taxRate: undefined }] }).isComplete
		).toBe(false)
		expect(calculateInvoiceAmounts({ lines: [vatLine], withholdingTax: "101" }).isComplete).toBe(
			false
		)
	})
	it("keeps mixed classifications and their separate VAT bases", () => {
		const value = calculateInvoiceAmounts({
			lines: [
				vatLine,
				{ ...vatLine, unitPrice: "50", taxType: "vat_exempt", taxRate: "0" },
				{ ...vatLine, unitPrice: "30", taxType: "zero_rated", taxRate: "0" },
				{ ...vatLine, unitPrice: "20", taxType: "non_vat", taxRate: "0" },
			],
		})
		expect(value).toMatchObject({
			isComplete: true,
			vatableSales: "100.00",
			vatExemptSales: "70.00",
			nonVatSales: "20.00",
			vatZeroRatedSales: "30.00",
			vatAmount: "12.00",
			totalAmountDue: "212.00",
		})
	})
	it("never assumes the original VAT rate for an already exempt statutory line", () => {
		const value = calculateInvoiceAmounts({
			statutoryDiscountEligible: true,
			lines: [{ ...vatLine, taxType: "vat_exempt", taxRate: "0" }],
		})
		expect(value.isComplete).toBe(false)
		expect(value.totalAmountDue).toBe("")
		expect(value.errors.join(" ")).toContain("verify the original VAT rate")
	})

	it("preserves explicitly recorded historical VAT without using a current tax rate", () => {
		const value = calculateInvoiceAmounts({
			historicalRecord: true,
			lines: [
				{
					...vatLine,
					unitPrice: "300",
					discountAmount: "20",
					taxRate: undefined,
					recordedVatAmount: "30",
				},
			],
		})
		expect(value).toMatchObject({
			isComplete: true,
			vatAmount: "30.00",
			netAmount: "280.00",
			totalAmountDue: "280.00",
		})
		expect(value.lines[0]?.vatAmount).toBe("30.00")
	})
})

describe("recorded invoice summary", () => {
	const recorded = {
		...vatLine,
		quantity: "2",
		discountAmount: "22.40",
		recordedVatAmount: "21.60",
	}
	it("reconstructs a VAT-inclusive trade summary from recorded VAT without a current rate", () => {
		expect(
			calculateRecordedInvoiceSummary({
				lines: [{ ...recorded, taxRate: undefined }],
				netAmount: "201.60",
			})
		).toEqual({
			calculationComplete: true,
			totalSalesVatInclusive: 224,
			lessVat: 24,
			amountNetOfVat: 200,
			discountBase: 20,
			statutoryDiscountAmount: 0,
		})
	})
	it("splits only verified, reconciled statutory face reductions into original VAT and net discount", () => {
		const input = {
			lines: [
				{
					...vatLine,
					taxType: "vat_exempt" as const,
					discountAmount: "32",
					recordedVatAmount: "0",
				},
			],
			netAmount: "80",
			statutoryDiscountAmount: "20",
			statutoryDiscountVerified: true,
		}
		expect(calculateRecordedInvoiceSummary(input)).toMatchObject({
			calculationComplete: true,
			totalSalesVatInclusive: 112,
			lessVat: 12,
			amountNetOfVat: 100,
			discountBase: 20,
			statutoryDiscountAmount: 20,
		})
		expect(calculateRecordedInvoiceSummary({ ...input, statutoryDiscountVerified: false })).toEqual(
			{}
		)
		expect(
			calculateRecordedInvoiceSummary({
				...input,
				lines: [{ ...input.lines[0]!, discountAmount: "22.40" }],
				netAmount: "89.60",
			})
		).toEqual({})
	})
	it("does not fabricate missing facts or reprice legacy mismatches", () => {
		expect(calculateRecordedInvoiceSummary({ lines: [recorded], netAmount: "200.00" })).toEqual({})
		expect(
			calculateRecordedInvoiceSummary({
				lines: [{ ...recorded, recordedVatAmount: undefined }],
				netAmount: "201.60",
			})
		).toEqual({})
		expect(
			calculateRecordedInvoiceSummary({
				lines: [{ ...recorded, taxType: undefined }],
				netAmount: "201.60",
			})
		).toEqual({})
	})
	it("does not apply a present-day statutory flag to historical VAT facts", () => {
		const result = calculateInvoiceAmounts({
			lines: [recorded],
			historicalRecord: true,
			statutoryDiscountEligible: true,
		})
		expect(result).toMatchObject({
			vatableSales: "180.00",
			vatExemptSales: "0.00",
			vatAmount: "21.60",
			netAmount: "201.60",
		})
	})
})
