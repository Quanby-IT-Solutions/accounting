import { renderEJournalTxt } from "./e-journal-layout"

describe("e-journal TXT layout", () => {
	it("writes deterministic UTF-8-safe content with reconciled trailer counts", () => {
		const input = {
			layoutVersion: "EJOURNAL-TXT-1.0-DRAFT",
			softwareName: "Quanby Computerized Accounting System",
			softwareVersion: "2026.08",
			tin: "123-456-789-000",
			registeredName: "Quanby Solutions Inc.",
			periodStart: "2026-05-01",
			periodEnd: "2026-05-31",
			branch: "1",
			terminal: "ALL",
			journalLineCount: 2,
			rows: [
				{
					recordType: "SALE",
					sourceDocumentNo: "OR-001",
					originalDocumentNo: "",
					journalReference: "TXN-001",
					transactionAt: "2026-05-01T01:00:00.000Z",
					taxTreatment: "vatable",
					taxableAmount: "100.00",
					vatAmount: "12.00",
					discountAmount: "0.00",
					debit: "0.00",
					credit: "0.00",
					status: "paid",
					description: "Coffee | tea\nreceipt",
				},
			],
		}
		const result = renderEJournalTxt(input)
		expect(result.content).toContain("Quanby Computerized Accounting System")
		expect(Buffer.from(result.content, "utf8").toString("utf8")).toBe(result.content)
		expect(result.content).toContain("Coffee tea receipt")
		expect(result.content).toContain(
			`TRAILER|SOURCE_ROWS:1|JOURNAL_LINES:2|SHA256:${result.checksum}`
		)
		expect(renderEJournalTxt(input).checksum).toBe(result.checksum)
	})
})
