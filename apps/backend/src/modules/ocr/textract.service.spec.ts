import { parseTextractBlocks } from "./textract.service"

describe("parseTextractBlocks", () => {
	it("prefers answered queries and converts detected tables", () => {
		const blocks = [
			{
				Id: "query",
				BlockType: "QUERY" as const,
				Query: { Alias: "invoice_number", Text: "What is the invoice number?" },
				Relationships: [{ Type: "ANSWER" as const, Ids: ["answer"] }],
			},
			{ Id: "answer", BlockType: "QUERY_RESULT" as const, Text: "INV-1001", Confidence: 98 },
			{
				Id: "table",
				BlockType: "TABLE" as const,
				Relationships: [{ Type: "CHILD" as const, Ids: ["header", "value"] }],
			},
			{
				Id: "header",
				BlockType: "CELL" as const,
				RowIndex: 1,
				ColumnIndex: 1,
				Relationships: [{ Type: "CHILD" as const, Ids: ["header-word"] }],
			},
			{ Id: "header-word", BlockType: "WORD" as const, Text: "Amount" },
			{
				Id: "value",
				BlockType: "CELL" as const,
				RowIndex: 2,
				ColumnIndex: 1,
				Relationships: [{ Type: "CHILD" as const, Ids: ["value-word"] }],
			},
			{ Id: "value-word", BlockType: "WORD" as const, Text: "100.00" },
		]

		const result = parseTextractBlocks(blocks, "invoices")

		expect(result.fields.invoice_number).toEqual({
			value: "INV-1001",
			confidence: 98,
			source: "query",
		})
		expect(result.tables).toEqual([{ headers: ["Amount"], rows: [["100.00"]] }])
		expect(result.overallConfidence).toBe(98)
	})

	it("maps printed sales-invoice labels to stable OCR field aliases", () => {
		const keyValueBlocks = [
			["business-style", "Business Style", "Software Services"],
			["terms", "Terms", "30 days"],
			["osca-pwd", "OSCA/PWD ID No.", "PWD-12345"],
			["cardholder-signature", "Cardholder's Signature", "Juan Dela Cruz"],
			["vatable-sales", "VATable Sales", "1000.00"],
			["vat-exempt-sales", "VAT-Exempt Sales", "200.00"],
			["vat-zero-rated-sales", "VAT Zero Rated Sales", "300.00"],
			["vat-amount", "VAT Amount", "120.00"],
			["total-sales", "Total Sales (VAT Inclusive)", "1620.00"],
			["less-vat", "Less VAT", "120.00"],
			["net-of-vat", "Amount Net of VAT", "1500.00"],
			["sc-pwd-discount", "Less SC/PWD-Discount", "100.00"],
			["withholding-tax", "Less Withholding Tax", "50.00"],
			["amount-due", "Amount Due", "1350.00"],
			["add-vat", "Add VAT", "120.00"],
			["total-amount-due", "Total Amount Due", "1470.00"],
		].flatMap(([id, label, value]) => [
			{
				Id: `${id}-key`,
				BlockType: "KEY_VALUE_SET" as const,
				EntityTypes: ["KEY" as const],
				Relationships: [
					{ Type: "CHILD" as const, Ids: [`${id}-key-word`] },
					{ Type: "VALUE" as const, Ids: [`${id}-value`] },
				],
			},
			{ Id: `${id}-key-word`, BlockType: "WORD" as const, Text: label },
			{
				Id: `${id}-value`,
				BlockType: "KEY_VALUE_SET" as const,
				EntityTypes: ["VALUE" as const],
				Confidence: 96,
				Relationships: [{ Type: "CHILD" as const, Ids: [`${id}-value-word`] }],
			},
			{ Id: `${id}-value-word`, BlockType: "WORD" as const, Text: value },
		])

		const result = parseTextractBlocks(keyValueBlocks, "invoices")

		expect(result.fields).toMatchObject({
			business_style: { value: "Software Services", source: "form" },
			terms: { value: "30 days", source: "form" },
			osca_pwd_id_no: { value: "PWD-12345", source: "form" },
			cardholder_signature: { value: "Juan Dela Cruz", source: "form" },
			vatable_sales: { value: "1000.00", source: "form" },
			vat_exempt_sales: { value: "200.00", source: "form" },
			vat_zero_rated_sales: { value: "300.00", source: "form" },
			vat_amount: { value: "120.00", source: "form" },
			total_sales_vat_inclusive: { value: "1620.00", source: "form" },
			less_vat: { value: "120.00", source: "form" },
			amount_net_of_vat: { value: "1500.00", source: "form" },
			sc_pwd_discount: { value: "100.00", source: "form" },
			withholding_tax: { value: "50.00", source: "form" },
			amount_due: { value: "1350.00", source: "form" },
			additional_vat: { value: "120.00", source: "form" },
			total_amount_due: { value: "1470.00", source: "form" },
		})
	})
})
