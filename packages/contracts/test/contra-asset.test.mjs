import assert from "node:assert/strict"
import test from "node:test"

import {
	CreateGlChartAccountSchema,
	UpdateGlChartAccountSchema,
} from "../dist/modules/v1/general-ledger/general-ledger.schema.js"

test("ledger account contracts accept the Contra Asset classification on create and update", () => {
	assert.equal(
		CreateGlChartAccountSchema.parse({
			accountCode: "1590",
			title: "Accumulated Depreciation",
			classification: "Contra Asset",
			normalBalance: "credit",
		}).classification,
		"Contra Asset"
	)
	assert.equal(
		UpdateGlChartAccountSchema.parse({ id: 1, classification: "Contra Asset" }).classification,
		"Contra Asset"
	)
})
