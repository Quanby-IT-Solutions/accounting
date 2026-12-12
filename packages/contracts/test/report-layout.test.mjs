import assert from "node:assert/strict"
import test from "node:test"

import { LedgerReportLayoutSchema, TaxReconciliationLayoutSchema } from "../dist/report-layout.js"

test("validates title and column projection for financial and tax working papers", () => {
	assert.deepEqual(
		LedgerReportLayoutSchema.parse({
			title: "  General ledger  ",
			columns: ["credit", "accountCode"],
		}),
		{ title: "General ledger", columns: ["credit", "accountCode"] }
	)
	assert.equal(
		TaxReconciliationLayoutSchema.safeParse({ columns: ["outputVat", "inputVat"] }).success,
		true
	)
	assert.equal(TaxReconciliationLayoutSchema.safeParse({ columns: ["credit"] }).success, false)
	assert.equal(
		TaxReconciliationLayoutSchema.safeParse({ columns: ["outputVat", "outputVat"] }).success,
		false
	)
	assert.equal(LedgerReportLayoutSchema.safeParse({ columns: [] }).success, false)
	assert.equal(
		LedgerReportLayoutSchema.safeParse({ title: "two\nlines", columns: ["credit"] }).success,
		false
	)
})
