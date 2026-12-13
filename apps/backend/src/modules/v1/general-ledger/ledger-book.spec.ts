import { buildLedgerBook, journalForMovement, ledgerBookCsv } from "./ledger-book"

const accounts = [
	{
		accountCode: "4000",
		accountName: "Sales",
		classification: "Revenue",
		normalBalance: "credit" as const,
	},
	{
		accountCode: "1010",
		accountName: "Cash in bank",
		classification: "Asset",
		normalBalance: "debit" as const,
	},
	{
		accountCode: "1200",
		accountName: "Accounts receivable",
		classification: "Asset",
		normalBalance: "debit" as const,
	},
	{
		accountCode: "5000",
		accountName: "Expense",
		classification: "Expense",
		normalBalance: "debit" as const,
	},
]

describe("monthly general ledger book", () => {
	it("keeps each account separate, in chart order, and summarizes a month by journal", () => {
		const book = buildLedgerBook({
			year: 2024,
			accounts,
			movements: [
				{
					accountCode: "1200",
					entryDate: "2024-01-05",
					debit: 100,
					credit: 0,
					sourceModule: "sales-invoice",
				},
				{
					accountCode: "1200",
					entryDate: "2024-01-20",
					debit: 50,
					credit: 0,
					sourceModule: "sales-invoice",
				},
				{
					accountCode: "1200",
					entryDate: "2024-01-31",
					debit: 0,
					credit: 80,
					sourceModule: "payments",
				},
				{
					accountCode: "1010",
					entryDate: "2024-01-31",
					debit: 80,
					credit: 0,
					sourceModule: "payments",
				},
				{
					accountCode: "4000",
					entryDate: "2024-01-05",
					debit: 0,
					credit: 150,
					sourceModule: "sales-invoice",
				},
				{
					accountCode: "1200",
					entryDate: "2023-12-31",
					debit: 25,
					credit: 0,
					sourceModule: "sales-invoice",
				},
				{ accountCode: "bad", entryDate: "not-a-date", debit: 1, credit: 0 },
			],
		})
		expect(book.map(section => section.accountCode)).toEqual(["1010", "1200", "4000", "5000"])
		const receivable = book[1]!
		expect(receivable.debitLines[0]).toMatchObject({
			dateLabel: "1-Jan",
			particular: "Beginning Balance",
			amount: "25.00",
		})
		expect(receivable.debitLines[1]).toMatchObject({
			dateLabel: "31-Jan",
			particular: "SALES",
			ref: "SDJ",
			amount: "150.00",
		})
		expect(receivable.creditLines[0]).toMatchObject({
			dateLabel: "31-Jan",
			particular: "CASH RECEIPTS",
			ref: "CRJ",
			amount: "80.00",
		})
		expect(receivable.debitTotal).toBe("175.00")
		expect(receivable.creditTotal).toBe("80.00")
		expect(receivable.endingBalance).toBe("95.00")
		expect(receivable.endingSide).toBe("debit")
		expect(book.some(section => section.accountCode === "bad")).toBe(false)
	})

	it("keeps distinct general-journal particulars and hides an account with no activity", () => {
		const book = buildLedgerBook({
			year: 2024,
			accounts,
			hideInactive: true,
			accountFrom: "1200",
			accountTo: "5000",
			movements: [
				{
					accountCode: "5000",
					entryDate: "2024-03-02",
					debit: 10,
					credit: 0,
					sourceModule: "general-ledger",
					description: "Tax remittance",
				},
				{
					accountCode: "5000",
					entryDate: "2024-03-18",
					debit: 5,
					credit: 0,
					sourceModule: "general-ledger",
					description: "VAT payable",
				},
				{
					accountCode: "1010",
					entryDate: "2024-03-02",
					debit: 1,
					credit: 0,
					sourceModule: "payments",
				},
			],
		})
		expect(book.map(section => section.accountCode)).toEqual(["5000"])
		expect(book[0]!.debitLines.map(line => line.particular)).toEqual([
			"TAX REMITTANCE",
			"VAT PAYABLE",
		])
		expect(book[0]!.debitLines[0]!.ref).toBe("GJ")
		expect(
			journalForMovement({
				sourceModule: "accounts-payable",
				sourceDocumentType: "ap_supplier_invoice",
			}).ref
		).toBe("PJ")
		expect(journalForMovement({ sourceDocumentType: "ap_voucher_payment" }).ref).toBe("CDJ")
		expect(journalForMovement({ sourceDocumentType: "commercial_invoice" })).toMatchObject({
			ref: "SDJ",
			particular: "SALES",
		})
		expect(ledgerBookCsv(book)).toContain("5000,Expense,31-Mar,TAX REMITTANCE,GJ,10.00")
		expect(ledgerBookCsv(book)).toContain("Ending Balance")
	})

	it("account, month and search filters each change the ledger", () => {
		const movements = [
			{
				accountCode: "1200",
				entryDate: "2024-01-15",
				debit: 100,
				credit: 0,
				sourceModule: "sales-invoice",
			},
			{
				accountCode: "1010",
				entryDate: "2024-01-31",
				debit: 40,
				credit: 0,
				sourceModule: "payments",
			},
			{
				accountCode: "1200",
				entryDate: "2024-02-10",
				debit: 0,
				credit: 25,
				sourceModule: "payments",
				referenceNo: "CR-55",
			},
		]
		const base = { year: 2024, accounts, movements, hideInactive: true }
		expect(
			buildLedgerBook({ ...base, accountCode: "1010" }).map(section => section.accountCode)
		).toEqual(["1010"])
		const february = buildLedgerBook({ ...base, month: 2 })
		const receivable = february.find(section => section.accountCode === "1200")!
		expect(receivable.debitLines.map(line => line.particular)).toEqual(["Beginning Balance"])
		expect(receivable.debitLines[0]).toMatchObject({ dateLabel: "1-Feb", amount: "100.00" })
		expect(receivable.creditLines[0]).toMatchObject({
			dateLabel: "29-Feb",
			ref: "CRJ",
			amount: "25.00",
		})
		const cash = february.find(section => section.accountCode === "1010")!
		expect(cash.debitLines.map(line => line.particular)).toEqual(["Beginning Balance"])
		expect(cash.creditLines).toEqual([])
		const january = buildLedgerBook({ ...base, month: 1 }).find(
			section => section.accountCode === "1200"
		)!
		expect(january.debitLines.map(line => line.particular)).toEqual(["SALES"])
		expect(january.creditLines).toEqual([])
		expect(
			buildLedgerBook({ ...base, search: "sales" }).map(section => section.accountCode)
		).toEqual(["1200"])
		expect(buildLedgerBook({ ...base, search: "crj" }).map(section => section.accountCode)).toEqual(
			["1010", "1200"]
		)
		expect(
			buildLedgerBook({ ...base, search: "1010" }).map(section => section.accountCode)
		).toEqual(["1010"])
		expect(
			buildLedgerBook({ ...base, search: "cr-55" }).map(section => section.accountCode)
		).toEqual(["1200"])
	})

	it("carries a credit opening balance on the credit side of a monthly ledger", () => {
		const [sales] = buildLedgerBook({
			year: 2024,
			month: 2,
			accountCode: "4000",
			accounts,
			movements: [
				{ accountCode: "4000", entryDate: "2024-01-15", debit: 0, credit: 150 },
				{ accountCode: "4000", entryDate: "2024-02-10", debit: 20, credit: 0 },
			],
		})
		expect(sales?.creditLines).toMatchObject([
			{ dateLabel: "1-Feb", particular: "Beginning Balance", amount: "150.00" },
		])
		expect(sales).toMatchObject({
			debitTotal: "20.00",
			creditTotal: "150.00",
			endingBalance: "130.00",
			endingSide: "credit",
		})
	})
})
