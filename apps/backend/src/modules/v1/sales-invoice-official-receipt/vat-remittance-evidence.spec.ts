import { validateLocalSalesBuyer, validateVatRemittanceReferences } from "./vat-on-local-sales"

describe("buyer classification and VAT remittance evidence", () => {
	it("requires a business buyer for buyer remittance and keeps consumer VAT with the seller", () => {
		expect(() => validateLocalSalesBuyer("buyer_withholding", "company")).not.toThrow()
		expect(() => validateLocalSalesBuyer("buyer_goods_ecozone", "government")).not.toThrow()
		expect(() => validateLocalSalesBuyer("seller_b2c", "individual")).not.toThrow()
		expect(() => validateLocalSalesBuyer("seller_b2c", "walk_in")).not.toThrow()
		expect(() => validateLocalSalesBuyer("buyer_withholding", "individual")).toThrow(
			"business buyer"
		)
		expect(() => validateLocalSalesBuyer("seller_b2c", "company")).toThrow("consumer")
	})

	it("allows only references for the invoice's recorded remittance method", () => {
		const withheld = { form1600VtReference: "VAT-2026-12", form2307Reference: "2307-108" }
		expect(validateVatRemittanceReferences("buyer_withholding", withheld)).toEqual(withheld)
		expect(
			validateVatRemittanceReferences("buyer_goods_ecozone", { form0605Reference: "0605-10" })
		).toEqual({ form0605Reference: "0605-10" })
		expect(validateVatRemittanceReferences("buyer_withholding", {})).toEqual({})
		expect(() => validateVatRemittanceReferences("buyer_goods_ecozone", withheld)).toThrow("0605")
		expect(() => validateVatRemittanceReferences("seller_b2c", withheld)).toThrow("buyer")
	})
})
