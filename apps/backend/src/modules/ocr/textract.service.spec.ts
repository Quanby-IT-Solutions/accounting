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
})
