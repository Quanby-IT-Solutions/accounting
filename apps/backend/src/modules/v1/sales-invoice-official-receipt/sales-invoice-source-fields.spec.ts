import { CreateSalesInvoiceSchema } from "../../../../../../packages/contracts/src/modules/v1/sales-invoice-official-receipt/sales-invoice-official-receipt.schema"

describe("sales invoice source-document contract", () => {
	const validInput = {
		companyId: "quanby-company-demo",
		branchId: 1,
		terminalId: 1,
		customerId: 1,
		transactionDate: "2026-07-30",
		salesType: "credit" as const,
		businessStyle: "Software Services",
		terms: "30 days",
		oscaPwdIdNo: "PWD-12345",
		cardholderSignature: "Juan Dela Cruz",
		scPwdDiscount: "100.00",
		withholdingTax: "50.00",
		additionalVat: "25.00",
		lineItems: [
			{
				productServiceId: 1,
				unit: "unit",
				description: "Computer monitor",
				quantity: "2",
				unitPrice: "15000.00",
				discountAmount: "0.00",
			},
			{
				productServiceId: 2,
				unit: "box",
				description: "HDMI cable",
				quantity: "4",
				unitPrice: "500.00",
				discountAmount: "0.00",
			},
		],
	}

	it("preserves the printed invoice header, adjustments, and line units", () => {
		const result = CreateSalesInvoiceSchema.parse(validInput)

		expect(result).toMatchObject({
			businessStyle: "Software Services",
			terms: "30 days",
			oscaPwdIdNo: "PWD-12345",
			cardholderSignature: "Juan Dela Cruz",
			scPwdDiscount: "100.00",
			withholdingTax: "50.00",
			additionalVat: "25.00",
		})
		expect(result.lineItems).toHaveLength(2)
		expect(result.lineItems[0]?.unit).toBe("unit")
		expect(result.lineItems[1]?.unit).toBe("box")
	})

	it.each(["scPwdDiscount", "withholdingTax", "additionalVat"] as const)(
		"rejects a negative %s adjustment",
		field => {
			const result = CreateSalesInvoiceSchema.safeParse({ ...validInput, [field]: "-0.01" })

			expect(result.success).toBe(false)
		}
	)
})
