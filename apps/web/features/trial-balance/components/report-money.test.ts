import assert from "node:assert/strict"
import { test } from "node:test"

import { reportMoney } from "./report-money"

test("report currency preserves maximum persisted cents, signs and unavailable states", () => {
	assert.equal(reportMoney("99999999999999.99"), "₱99,999,999,999,999.99")
	assert.equal(reportMoney("-0.01"), "-₱0.01")
	assert.equal(reportMoney("0.00"), "₱0.00")
	assert.equal(reportMoney(null), "Unavailable")
})
