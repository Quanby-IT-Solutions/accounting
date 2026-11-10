import assert from "node:assert/strict"
import test from "node:test"

import {
	ExportTrialBalanceRunSchema,
	GenerateTrialBalanceRunSchema,
	TrialBalanceLedgerInputSchema,
} from "../../packages/contracts/dist/modules/v1/trial-balance/trial-balance.schema.js"

test("monthly trial balance callers retain their default scope", () => {
	assert.deepEqual(GenerateTrialBalanceRunSchema.parse({ periodId: 3 }), {
		periodId: 3,
		reportScope: "monthly",
		mode: "draft",
	})
})

test("annual generation requires an explicit historical year instead of one monthly period", () => {
	assert.deepEqual(
		GenerateTrialBalanceRunSchema.parse({ reportScope: "annual", fiscalYear: "2023" }),
		{
			reportScope: "annual",
			fiscalYear: "2023",
			mode: "draft",
		}
	)
	for (const invalid of [
		{},
		{ reportScope: "annual" },
		{ reportScope: "annual", fiscalYear: "2023", periodId: 1 },
		{ reportScope: "annual", fiscalYear: "23" },
		{ reportScope: "annual", fiscalYear: "1899" },
		{ reportScope: "annual", fiscalYear: "2023-01-01" },
	])
		assert.equal(
			GenerateTrialBalanceRunSchema.safeParse(invalid).success,
			false,
			JSON.stringify(invalid)
		)
})

test("workbook export and saved account-ledger inputs have bounded identifiers and months", () => {
	assert.equal(ExportTrialBalanceRunSchema.parse({ id: 1, format: "xlsx" }).format, "xlsx")
	assert.deepEqual(TrialBalanceLedgerInputSchema.parse({ runId: 1, lineId: 2, month: 12 }), {
		runId: 1,
		lineId: 2,
		month: 12,
	})
	for (const month of [0, 13, 1.5])
		assert.equal(
			TrialBalanceLedgerInputSchema.safeParse({ runId: 1, lineId: 2, month }).success,
			false
		)
	assert.equal(TrialBalanceLedgerInputSchema.safeParse({ runId: 0, lineId: 2 }).success, false)
})
