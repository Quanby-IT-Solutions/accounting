import assert from "node:assert/strict"
import test from "node:test"

import {
	deriveInvoiceReportAmounts,
	invoiceReportCsv,
	sumInvoiceReportAmounts,
} from "../src/invoice-report.ts"

const facts = (override = {}) => ({
	includedInFinancials: true,
	originalAmount: "1120.00",
	postedCreditMemoAmount: "0.00",
	postedStandaloneRefundAmount: "0.00",
	postedTenderRefundAmount: "0.00",
	outstandingAmount: "1120.00",
	...override,
})

test("a linked cash refund settles its existing credit memo without deducting a second credit", () => {
	assert.deepEqual(
		deriveInvoiceReportAmounts(
			facts({
				postedCreditMemoAmount: "112.00",
				postedTenderRefundAmount: "100.00",
				outstandingAmount: "0.00",
			})
		),
		{
			includedInFinancials: true,
			originalAmount: "1120.00",
			creditAmount: "112.00",
			netAmount: "1008.00",
			outstandingAmount: "0.00",
			tenderRefundAmount: "100.00",
		}
	)
})

test("legacy standalone financial refunds count once alongside posted credit memos", () => {
	const row = deriveInvoiceReportAmounts(
		facts({
			postedCreditMemoAmount: "112",
			postedStandaloneRefundAmount: "56.0",
			postedTenderRefundAmount: "156.00",
			outstandingAmount: "952",
		})
	)
	assert.equal(row.creditAmount, "168.00")
	assert.equal(row.netAmount, "952.00")
	assert.equal(row.tenderRefundAmount, "156.00")
})

test("withholding applied to settlement is never inferred to be cash returned", () => {
	const row = deriveInvoiceReportAmounts(
		facts({
			postedCreditMemoAmount: "1120.00",
			postedTenderRefundAmount: "1000.00",
			outstandingAmount: "0.00",
		})
	)
	assert.equal(row.creditAmount, "1120.00")
	assert.equal(row.netAmount, "0.00")
	assert.equal(row.tenderRefundAmount, "1000.00")
})

for (const reason of ["draft", "void", "cancelled", "historical", "manual paper", "unconfirmed"]) {
	test(`${reason} face amount remains visible but is excluded from financial totals`, () => {
		const row = deriveInvoiceReportAmounts(facts({ includedInFinancials: false }))
		assert.equal(row.originalAmount, "1120.00")
		assert.equal(row.netAmount, "0.00")
		assert.deepEqual(sumInvoiceReportAmounts([row]), {
			originalAmount: "0.00",
			creditAmount: "0.00",
			netAmount: "0.00",
			outstandingAmount: "0.00",
			tenderRefundAmount: "0.00",
		})
	})
}

test("filtered totals aggregate cents exactly over all admitted rows and preserve input", () => {
	const rows = [
		deriveInvoiceReportAmounts(facts({ originalAmount: "0.10", outstandingAmount: "0.10" })),
		deriveInvoiceReportAmounts(
			facts({ originalAmount: "0.20", postedCreditMemoAmount: "0.01", outstandingAmount: "0.19" })
		),
		deriveInvoiceReportAmounts(facts({ includedInFinancials: false })),
	]
	const before = structuredClone(rows)
	assert.deepEqual(sumInvoiceReportAmounts(rows), {
		originalAmount: "0.30",
		creditAmount: "0.01",
		netAmount: "0.29",
		outstandingAmount: "0.29",
		tenderRefundAmount: "0.00",
	})
	assert.deepEqual(rows, before)
})

test("a verified refund on an excluded invoice remains actual tender returned without adding sales", () => {
	const row = deriveInvoiceReportAmounts(
		facts({ includedInFinancials: false, postedTenderRefundAmount: "20.00" })
	)
	assert.equal(row.originalAmount, "1120.00")
	assert.equal(row.creditAmount, "0.00")
	assert.equal(row.netAmount, "0.00")
	assert.equal(row.tenderRefundAmount, "20.00")
	assert.deepEqual(sumInvoiceReportAmounts([row]), {
		originalAmount: "0.00",
		creditAmount: "0.00",
		netAmount: "0.00",
		outstandingAmount: "0.00",
		tenderRefundAmount: "20.00",
	})
})

test("totals exceed JavaScript safe integer cents without losing one cent", () => {
	const row = deriveInvoiceReportAmounts(
		facts({
			originalAmount: "99999999999999.99",
			postedCreditMemoAmount: "0.01",
			outstandingAmount: "99999999999999.98",
		})
	)
	assert.deepEqual(sumInvoiceReportAmounts([row, row]), {
		originalAmount: "199999999999999.98",
		creditAmount: "0.02",
		netAmount: "199999999999999.96",
		outstandingAmount: "199999999999999.96",
		tenderRefundAmount: "0.00",
	})
})

test("overcredits and impossible outstanding balances require review instead of silent clamps", () => {
	assert.throws(
		() => deriveInvoiceReportAmounts(facts({ postedCreditMemoAmount: "1120.01" })),
		/CREDITS_EXCEED_ORIGINAL/
	)
	assert.throws(
		() => deriveInvoiceReportAmounts(facts({ postedCreditMemoAmount: "100.00" })),
		/OUTSTANDING_EXCEEDS_NET/
	)
	assert.throws(
		() => deriveInvoiceReportAmounts(facts({ includedInFinancials: undefined })),
		/ADMISSION_REQUIRED/
	)
})

for (const invalid of ["-0.01", "NaN", "Infinity", "1.001", "1e3", "", "1,000.00", " 1.00", 1]) {
	test(`rejects malformed recorded money ${JSON.stringify(invalid)}`, () => {
		assert.throws(
			() => deriveInvoiceReportAmounts(facts({ originalAmount: invalid })),
			/AMOUNT_INVALID/
		)
	})
}

test("CSV escapes commas, quotes, newlines and empty cells without changing sources", () => {
	const rows = [["Buyer, Inc.", 'Reference "original"', "Line1\nLine2", null, undefined, "0.10"]]
	const before = structuredClone(rows)
	assert.equal(
		invoiceReportCsv(["Buyer", "Reference", "Notes", "Empty1", "Empty2", "Amount"], rows),
		'\uFEFFBuyer,Reference,Notes,Empty1,Empty2,Amount\r\n"Buyer, Inc.","Reference ""original""","Line1\nLine2",,,0.10\r\n'
	)
	assert.deepEqual(rows, before)
})

for (const formula of [
	"=1+1",
	"+SUM(A1:A2)",
	"-1+2",
	"@SUM(A1:A2)",
	'  =HYPERLINK("x")',
	"\t=1",
	"\r+1",
	"\n@A1",
	"\uFEFF=1",
]) {
	test(`CSV neutralizes a formula-like source label ${JSON.stringify(formula)}`, () => {
		const csv = invoiceReportCsv(["Label"], [[formula]])
		const expected = `'${formula}`
		const escaped = /[",\r\n]/.test(expected) ? `"${expected.replace(/"/g, '""')}"` : expected
		assert.equal(csv, `\uFEFFLabel\r\n${escaped}\r\n`)
	})
}

test("CSV protects headers and rejects malformed row shapes or nonfinite numbers", () => {
	assert.equal(
		invoiceReportCsv(["=unsafe", "Amount"], [["normal", 10]]),
		"\uFEFF'=unsafe,Amount\r\nnormal,10\r\n"
	)
	assert.throws(() => invoiceReportCsv(["One"], [["one", "two"]]), /COLUMN_MISMATCH/)
	assert.throws(() => invoiceReportCsv(["One"], [[Number.NaN]]), /CSV_NUMBER_INVALID/)
})
