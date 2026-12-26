import {
	localSalesTaxForLine,
	summarizeVatOnLocalSales,
	validateLocalSalesSelection,
} from "./vat-on-local-sales"

describe("VAT on Local Sales", () => {
	test("retains non-taxable classifications and requires the prescribed rate", () => {
		expect(localSalesTaxForLine("zero_rated", "0", false)).toBeNull()
		expect(localSalesTaxForLine("vat_exempt", "0", false)).toBeNull()
		expect(localSalesTaxForLine("vatable", "0.1200", false)).toBe("0.12")
		expect(() => localSalesTaxForLine("vatable", "0.1", false)).toThrow("12%")
		expect(localSalesTaxForLine("non_vat", "0", true)).toBe("0.12")
		expect(localSalesTaxForLine("out_of_scope", "0", true)).toBeNull()
	})

	test("records the gross transaction and deducts CWT separately from buyer-remitted VAT", () => {
		expect(
			summarizeVatOnLocalSales("buyer_goods_ecozone", "100.00", "12.00", "125.00", "2.00")
		).toEqual({
			remittance: "buyer_goods_ecozone",
			taxableSales: "100.00",
			vatAmount: "12.00",
			grossTransactionValue: "137.00",
			amountDueToSeller: "123.00",
		})
	})

	test("retains seller-remitted local VAT in gross and collectible amounts", () => {
		expect(summarizeVatOnLocalSales("seller_b2c", "100", "12", "112", "2")).toMatchObject({
			grossTransactionValue: "112.00",
			amountDueToSeller: "110.00",
		})
	})

	test("requires a configured company, a registered business buyer (for B2B) and current retail evidence", () => {
		const selection = {
			remittance: "buyer_withholding" as const,
			regime: "rbe_ith" as const,
			buyerTin: "000-000-211-00000",
		}
		expect(validateLocalSalesSelection(selection)).toBe("buyer_withholding")
		expect(() => validateLocalSalesSelection({ ...selection, regime: null })).toThrow(
			"Company Profile"
		)
		expect(() => validateLocalSalesSelection({ ...selection, buyerTin: null })).toThrow(
			"business buyer"
		)
		expect(() => validateLocalSalesSelection({ ...selection, unsupportedInvoice: true })).toThrow(
			"new electronic invoices"
		)
		expect(
			validateLocalSalesSelection({ ...selection, remittance: "seller_b2c", buyerTin: null })
		).toBe("seller_b2c")
	})
})
