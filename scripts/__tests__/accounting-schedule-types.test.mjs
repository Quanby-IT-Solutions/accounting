import assert from "node:assert/strict"
import { createRequire } from "node:module"
import { resolve } from "node:path"
import test from "node:test"

const root = resolve(import.meta.dirname, "../..")
const require = createRequire(resolve(root, "packages/contracts/package.json"))

const { accountingScheduleTypes, accountingScheduleTypeRoutes, isAccountingScheduleType } = require(
	resolve(root, "packages/contracts/dist/accounting-schedule-types.js")
)

test("supported schedule types are a non-empty unique catalog", () => {
	assert.ok(accountingScheduleTypes.length >= 5)
	assert.equal(new Set(accountingScheduleTypes).size, accountingScheduleTypes.length)
})

test("every schedule type has a real accounting route", () => {
	for (const type of accountingScheduleTypes) {
		assert.equal(isAccountingScheduleType(type), true)
		const route = accountingScheduleTypeRoutes[type]
		assert.match(route, /^\/accounting\//)
	}
})

test("rejects free-text and placeholder schedule types", () => {
	assert.equal(isAccountingScheduleType("Accounts Receivable Aging"), true)
	assert.equal(isAccountingScheduleType("Accounts Receivable Aging Demo"), false)
	assert.equal(isAccountingScheduleType("vapt testing only"), false)
	assert.equal(isAccountingScheduleType(""), false)
})
