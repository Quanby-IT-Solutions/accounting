import ExcelJS from "exceljs"

import {
	buildTrialBalancePdfBase64,
	buildTrialBalanceXlsxBase64,
	type TrialBalanceDocumentModel,
} from "./trial-balance-document"

function model(): TrialBalanceDocumentModel {
	return {
		companyName: "Example Learning Corporation",
		currencyCode: "PHP",
		runNo: "TB-2023-001",
		reportScope: "annual",
		periodStart: "2023-01-01",
		periodEnd: "2023-12-31",
		status: "draft",
		generatedAt: "2024-01-05T03:00:00Z",
		lines: [
			{
				accountCode: "1000",
				accountName: "Cash",
				beginningBalance: "0.00",
				beginningBalanceSide: "zero",
				periodDebit: "0.30",
				periodCredit: "0.00",
				endingDebit: "0.30",
				endingCredit: "0.00",
			},
			{
				accountCode: "3000",
				accountName: "Capital",
				beginningBalance: "0.00",
				beginningBalanceSide: "zero",
				periodDebit: "0.00",
				periodCredit: "0.30",
				endingDebit: "0.00",
				endingCredit: "0.30",
			},
			{
				accountCode: "5000",
				accountName: "Zero-balance expense",
				beginningBalance: "0.00",
				beginningBalanceSide: "zero",
				periodDebit: "0.00",
				periodCredit: "0.00",
				endingDebit: "0.00",
				endingCredit: "0.00",
			},
		],
		ledgerSnapshotAvailable: true,
		ledgerLines: [
			{
				accountCode: "1000",
				entryDate: new Date("2022-12-31T16:00:00Z"),
				referenceNo: "JV-001",
				description: "First contribution",
				debitAmount: "0.10",
				creditAmount: "0.00",
				sourceModule: "journal",
				sourceDocumentType: "journal-entry",
				sourceRecordId: "9007199254740993",
			},
			{
				accountCode: "3000",
				entryDate: "2023-01-01",
				referenceNo: "JV-001",
				description: "First contribution",
				debitAmount: "0.00",
				creditAmount: "0.10",
			},
			{
				accountCode: "1000",
				entryDate: "2023-02-01",
				referenceNo: "JV-002",
				description: "Second contribution",
				debitAmount: "0.20",
				creditAmount: "0.00",
			},
			{
				accountCode: "3000",
				entryDate: "2023-02-01",
				referenceNo: "JV-002",
				description: "Second contribution",
				debitAmount: "0.00",
				creditAmount: "0.20",
			},
		],
	}
}

async function workbook(input: TrialBalanceDocumentModel) {
	const result = new ExcelJS.Workbook()
	const bytes = Uint8Array.from(Buffer.from(await buildTrialBalanceXlsxBase64(input), "base64"))
	await result.xlsx.load(bytes.buffer)
	return result
}

function rowWith(sheet: ExcelJS.Worksheet, column: number, value: string) {
	let found: ExcelJS.Row | undefined
	sheet.eachRow(row => {
		if (row.getCell(column).value === value && !found) found = row
	})
	if (!found) throw new Error(`Missing row ${value}`)
	return found
}

describe("trial balance document exports", () => {
	it("writes three sheets with dynamic headings, identical two-decimal annual values and cached control formulas", async () => {
		const result = await workbook(model())
		expect(result.worksheets.map(sheet => sheet.name)).toEqual([
			"ANNUAL",
			"ANNUAL ROUNDED",
			"Ledger",
		])
		const annual = result.getWorksheet("ANNUAL")!
		const rounded = result.getWorksheet("ANNUAL ROUNDED")!
		expect(rounded.getCell("A4").value).toBe("Two decimal places. Currency: PHP")
		const final = await workbook({ ...model(), status: "final" })
		expect(final.getWorksheet("ANNUAL ROUNDED")!.getCell("A4").value).toBe(
			"Final (2 decimal places). Currency: PHP"
		)
		expect(annual.getCell("A1").value).toBe("Example Learning Corporation")
		expect(annual.getCell("A3").value).toContain("2023")
		for (const sheet of [annual, rounded]) {
			expect(sheet.getCell("C8").value).toBe(0.3)
			expect(sheet.getCell("D9").value).toBe(0.3)
			expect(sheet.getCell("B10").value).toBe("Zero-balance expense")
			expect(sheet.getCell("C10").value).toBe(0)
			expect(sheet.getCell("C8").numFmt).toContain("0.00")
			const total = rowWith(sheet, 2, "TOTAL")
			expect(total.getCell(3).value).toEqual({ formula: "SUM(C8:C10)", result: 0.3 })
			expect(total.getCell(4).value).toEqual({ formula: "SUM(D8:D10)", result: 0.3 })
			const difference = sheet.getRow(total.number + 1).getCell(4)
			expect(difference.formula).toBe(`C${total.number}-D${total.number}`)
			expect(difference.result).toBe(0)
			expect(sheet.pageSetup.orientation).toBe("portrait")
			expect(sheet.pageSetup.paperSize).toBe(9)
			expect(sheet.pageSetup.printArea).toBe("A1:D13")
			expect(sheet.pageSetup.printTitlesRow).toBe("1:7")
		}
	})

	it("groups captured ledger transactions by Manila month with exact opening and closing balances", async () => {
		const input = model()
		input.lines[0] = {
			...input.lines[0]!,
			beginningBalance: "100.00",
			beginningBalanceSide: "debit",
			endingDebit: "100.30",
		}
		const ledger = (await workbook(input)).getWorksheet("Ledger")!
		expect(rowWith(ledger, 3, "Opening balance").getCell(6).value).toBe(100)
		const january = rowWith(ledger, 1, "2023-01")
		expect(january.getCell(4).value).toBe(0.1)
		expect(january.getCell(6).value).toBe(100.1)
		const february = rowWith(ledger, 1, "2023-02")
		expect(february.getCell(4).value).toBe(0.2)
		expect(february.getCell(6).value).toBe(100.3)
		expect(rowWith(ledger, 3, "Closing balance").getCell(6).value).toBe(100.3)
		const transaction = rowWith(ledger, 2, "JV-001")
		expect(transaction.getCell(1).value).toBe("2023-01-01")
		expect(transaction.getCell(8).value).toContain("ID: 9007199254740993")
		expect(ledger.pageSetup.orientation).toBe("landscape")
	})

	it("marks ledger detail unavailable for legacy runs without inventing transactions", async () => {
		const input = { ...model(), ledgerSnapshotAvailable: false, ledgerLines: [] }
		const ledger = (await workbook(input)).getWorksheet("Ledger")!
		expect(ledger.getCell("A5").value).toContain("Ledger snapshot unavailable")
		const values: string[] = []
		ledger.eachRow(row => row.eachCell(cell => values.push(String(cell.value ?? ""))))
		expect(values.some(value => value.includes("JV-001"))).toBe(false)
	})

	it("rejects mismatched snapshots and Excel values that would lose cents", async () => {
		const mismatch = model()
		mismatch.ledgerLines = mismatch.ledgerLines.slice(1)
		await expect(buildTrialBalanceXlsxBase64(mismatch)).rejects.toThrow("does not reconcile")
		const tooLarge = model()
		tooLarge.lines[0] = { ...tooLarge.lines[0]!, endingDebit: "10000000000000.01" }
		await expect(buildTrialBalanceXlsxBase64(tooLarge)).rejects.toThrow(
			"safe two-decimal numeric precision"
		)
	})

	it("creates a real paginated PDF with dynamic company/report metadata", async () => {
		const compact = Buffer.from(await buildTrialBalancePdfBase64(model()), "base64").toString(
			"latin1"
		)
		expect((compact.match(/\/Type \/Page\b/g) ?? []).length).toBe(1)
		const input = model()
		input.lines = Array.from({ length: 100 }, (_, index) => ({
			...input.lines[2]!,
			accountCode: String(index),
			accountName: `Account ${index}: longer account name for a readable report row`,
		}))
		const result = Buffer.from(await buildTrialBalancePdfBase64(input), "base64")
		expect(result.subarray(0, 5).toString()).toBe("%PDF-")
		const contents = result.toString("latin1")
		expect(contents).toContain("Trial Balance - Example Learning Corporation - TB-2023-001")
		expect((contents.match(/\/Type \/Page\b/g) ?? []).length).toBeGreaterThan(1)
	})
})
