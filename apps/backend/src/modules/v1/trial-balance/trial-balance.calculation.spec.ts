import {
	reconcileSupportingSchedule,
	type SourceInvoice,
	type SourceMovement,
} from "./supporting-schedule.calculation"
import {
	calculateBalances,
	type ReportingAccount,
	type ReportingLedgerLine,
} from "./trial-balance.calculation"

const start = new Date("2026-11-01T00:00:00+08:00")
const end = new Date("2026-11-30T23:59:59.999+08:00")
const account: ReportingAccount = {
	accountId: 1,
	accountCode: "CUSTOM-CONTROL",
	accountName: "Company control",
	classification: "asset",
	normalBalance: "debit",
}
const row = (
	entryId: number,
	accountId: number,
	debitAmount: string,
	creditAmount: string,
	date = "2026-11-10T12:00:00+08:00"
): ReportingLedgerLine => ({
	...account,
	lineId: entryId * 10 + accountId,
	entryId,
	accountId,
	accountCode: accountId === 1 ? account.accountCode : `CUSTOM-${accountId}`,
	accountName: `Company ${accountId}`,
	entryDate: new Date(date),
	referenceNo: `JE-${entryId}`,
	description: "Recorded posting",
	sourceModule: "sales-invoice",
	sourceDocumentType: "sales_invoice",
	debitAmount,
	creditAmount,
})
const invoice: SourceInvoice = {
	kind: "sales",
	id: 5,
	entryId: 1,
	invoiceNo: "SI-5",
	amount: "100.00",
	date: new Date("2026-11-10T12:00:00+08:00"),
	partyKey: "customer:7",
	partyName: "Customer Seven",
	bookSourceId: 77,
}
const original = [row(1, 1, "100.00", "0.00"), row(1, 2, "0.00", "100.00")]
const input = {
	runId: 4,
	lineId: 10,
	...account,
	periodStart: "2026-11-01",
	periodEnd: "2026-11-30",
	endingDebit: "100.00",
	endingCredit: "0.00",
}
const movement = (
	entryId: number,
	amount: string,
	date = "2026-11-11T12:00:00+08:00"
): SourceMovement => ({
	entryId,
	invoiceKey: "sales:5",
	date: new Date(date),
	amount,
	supported: true,
})

describe("all-account date-cutoff Trial Balance", () => {
	it("includes zero COA accounts and exact cents without floating residuals", () => {
		const result = calculateBalances(
			[account, { ...account, accountId: null, accountCode: "UNUSED" }],
			[row(1, 1, "0.10", "0"), row(2, 1, "0.20", "0"), row(3, 2, "0", "0.30")],
			start,
			end
		)
		expect(result.totalDebit).toBe("0.30")
		expect(result.totalCredit).toBe("0.30")
		expect(result.isBalanced).toBe(true)
		expect(result.lines.find(line => line.accountCode === "UNUSED")?.endingDebit).toBe("0.00")
	})
	it("flags unbalanced debit/credit totals and preserves the exact difference", () => {
		const result = calculateBalances(
			[],
			[row(1, 1, "100.00", "0"), row(1, 2, "0", "99.99")],
			start,
			end
		)
		expect(result.isBalanced).toBe(false)
		expect(result.variance).toBe("0.01")
	})
	it("includes previous-year/opening balances regardless of period label", () => {
		const result = calculateBalances(
			[],
			[row(1, 1, "100", "0", "2025-12-01T00:00:00+08:00"), row(2, 1, "0", "40")],
			start,
			end
		)
		expect(result.lines[0]).toMatchObject({
			beginningBalance: "100.00",
			beginningBalanceSide: "debit",
			periodCredit: "40.00",
			endingDebit: "60.00",
		})
	})
	it("uses Manila month boundaries, excludes future entries, and preserves credit balances", () => {
		const result = calculateBalances(
			[],
			[
				row(1, 1, "0", "10", "2026-10-31T23:59:59+08:00"),
				row(2, 1, "0", "20", "2026-11-01T00:00:00+08:00"),
				row(3, 1, "0", "30", "2026-11-30T23:59:59.999+08:00"),
				row(4, 1, "1000", "0", "2026-12-01T00:00:00+08:00"),
			],
			start,
			end
		)
		expect(result.lines[0]).toMatchObject({
			beginningBalance: "10.00",
			beginningBalanceSide: "credit",
			periodCredit: "50.00",
			endingCredit: "60.00",
		})
		expect(result.sourceEntryCount).toBe(2)
	})
	it("retains cents beyond Number safe precision", () => {
		const result = calculateBalances(
			[],
			[row(1, 1, "99999999999999.99", "0"), row(1, 2, "0", "99999999999999.99")],
			start,
			end
		)
		expect(result.totalDebit).toBe("99999999999999.99")
		expect(result.isBalanced).toBe(true)
	})
})

describe("independent source schedules", () => {
	it("reconciles AR with partial settlement using arbitrary actual account codes", () => {
		const result = reconcileSupportingSchedule(
			{ ...input, endingDebit: "60.00" },
			[...original, row(2, 1, "0", "40", "2026-11-11T12:00:00+08:00")],
			[invoice],
			[movement(2, "-40.00")]
		)
		expect(result.status).toBe("reconciled")
		expect(result.scheduleTotal).toBe("60.00")
		expect(result.difference).toBe("0.00")
		expect(result.parties[0]?.closing).toBe("60.00")
	})
	it("reports a real AR mismatch rather than allocating the residual", () => {
		const result = reconcileSupportingSchedule(
			{ ...input, endingDebit: "70.00" },
			[...original, row(2, 1, "0", "30", "2026-11-11T12:00:00+08:00")],
			[invoice],
			[movement(2, "-40.00")]
		)
		expect(result.status).toBe("mismatch")
		expect(result.difference).toBe("-10.00")
		expect(result.invoices).toHaveLength(1)
	})
	it.each([false, true])(
		"normalizes AP credit controls and reports match/mismatch (%s)",
		mismatch => {
			const ap: SourceInvoice = {
				...invoice,
				kind: "purchase",
				partyKey: "supplier:8",
				partyName: "Vendor Eight",
			}
			const result = reconcileSupportingSchedule(
				{ ...input, normalBalance: "credit", endingDebit: "0.00", endingCredit: "70.00" },
				[
					{ ...row(1, 1, "0", "100"), classification: "liability", normalBalance: "credit" },
					row(1, 2, "100", "0"),
					row(2, 1, "30", "0", "2026-11-11T12:00:00+08:00"),
				],
				[ap],
				[{ ...movement(2, mismatch ? "-40.00" : "-30.00"), invoiceKey: "purchase:5" }]
			)
			expect(result.basis).toBe("credit")
			expect(result.controlBalance).toBe("70.00")
			expect(result.status).toBe(mismatch ? "mismatch" : "reconciled")
		}
	)
	it("reconstructs opening source balances and excludes later settlements", () => {
		const old = { ...invoice, date: new Date("2026-10-10T12:00:00+08:00") }
		const ledger = [
			row(1, 1, "100", "0", "2026-10-10T12:00:00+08:00"),
			row(1, 2, "0", "100", "2026-10-10T12:00:00+08:00"),
			row(2, 1, "0", "20", "2026-10-11T12:00:00+08:00"),
			row(3, 1, "0", "30", "2026-11-11T12:00:00+08:00"),
			row(4, 1, "0", "50", "2026-12-01T12:00:00+08:00"),
		]
		const result = reconcileSupportingSchedule(
			{ ...input, endingDebit: "50.00" },
			ledger,
			[old],
			[
				movement(2, "-20.00", "2026-10-11T12:00:00+08:00"),
				movement(3, "-30.00"),
				movement(4, "-50.00", "2026-12-01T12:00:00+08:00"),
			]
		)
		expect(result.invoices[0]).toMatchObject({
			opening: "80.00",
			movement: "-30.00",
			closing: "50.00",
		})
		expect(result.status).toBe("reconciled")
	})
	it("preserves customer credit notes and credit balances; paired refunds settle the credit only once", () => {
		const ledger = [
			...original,
			row(2, 1, "0", "80", "2026-11-11T12:00:00+08:00"),
			row(3, 1, "0", "40", "2026-11-11T12:00:00+08:00"),
		]
		const credit = reconcileSupportingSchedule(
			{ ...input, endingDebit: "0.00", endingCredit: "20.00" },
			ledger,
			[invoice],
			[movement(2, "-80.00"), movement(3, "-40.00")]
		)
		expect(credit.scheduleTotal).toBe("-20.00")
		expect(credit.status).toBe("reconciled")
		const settled = reconcileSupportingSchedule(
			{ ...input, endingDebit: "0.00", endingCredit: "0.00" },
			[...ledger, row(4, 1, "20", "0", "2026-11-11T12:00:00+08:00")],
			[invoice],
			[movement(2, "-80.00"), movement(3, "-40.00"), movement(4, "20.00")]
		)
		expect(settled.scheduleTotal).toBe("0.00")
		expect(settled.status).toBe("reconciled")
	})
	it("does not certify manual/opening postings or invent source invoices", () => {
		const result = reconcileSupportingSchedule(
			{ ...input, endingDebit: "110.00" },
			[...original, row(2, 1, "10", "0")],
			[invoice],
			[]
		)
		expect(result.status).toBe("unsupported")
		expect(result.difference).toBe("-10.00")
		expect(result.entries[1]?.invoice).toBeNull()
	})
	it("returns a no-source-data state for an unused account", () => {
		const result = reconcileSupportingSchedule({ ...input, endingDebit: "0.00" }, [], [], [])
		expect(result.status).toBe("no-source-data")
		expect(result.scheduleTotal).toBeNull()
	})
	it("shows invoice trace even for a non-control account without certifying reconciliation", () => {
		const result = reconcileSupportingSchedule(
			{ ...input, accountId: 2, accountCode: "CUSTOM-2", endingDebit: "0", endingCredit: "100" },
			original,
			[invoice],
			[]
		)
		expect(result.status).toBe("unsupported")
		expect(result.entries[0]?.invoice?.id).toBe(5)
	})
	it("refuses ambiguous source control identity rather than choosing an account by code/name", () => {
		const result = reconcileSupportingSchedule(
			input,
			[...original, row(1, 3, "100", "0")],
			[invoice],
			[]
		)
		expect(result.status).toBe("unsupported")
		expect(result.scheduleTotal).toBeNull()
	})
	it("does not certify sources whose company COA linkage is unavailable", () => {
		const result = reconcileSupportingSchedule(
			input,
			original.map(row => ({ ...row, primaryAccountId: null })),
			[invoice],
			[]
		)
		expect(result.status).toBe("unsupported")
	})

	it("flags stale saved Trial Balances and unsupported adjustment evidence", () => {
		expect(
			reconcileSupportingSchedule({ ...input, endingDebit: "90" }, original, [invoice], []).status
		).toBe("stale")
		const result = reconcileSupportingSchedule(
			input,
			[...original, row(2, 1, "0", "0", "2026-11-11T12:00:00+08:00")],
			[invoice],
			[{ ...movement(2, "0"), supported: false }]
		)
		expect(result.status).toBe("unsupported")
	})
})
