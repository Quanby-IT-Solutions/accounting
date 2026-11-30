import assert from "node:assert/strict"
import test from "node:test"

import { SHARED_BILL_FOOD_REQUIRED, sharedBillFoodBase } from "../dist/bir-functional.js"

test("a shared dining bill uses only food lines", () => {
	const base = sharedBillFoodBase([
		{ isFood: true, grossVatInclusive: 1120, ordinaryDiscount: 20 },
		{ isFood: false, grossVatInclusive: 300, ordinaryDiscount: 50 },
	])
	assert.equal(base.hasFood, true)
	assert.equal(base.foodGross, 1120)
	assert.equal(base.ordinaryDiscount, 20)
	assert.equal(base.grossVatInclusive, 1100)
	assert.match(SHARED_BILL_FOOD_REQUIRED, /food or restaurant meal/)
})

test("a bill with no food line has no shared-bill base", () => {
	const base = sharedBillFoodBase([
		{ isFood: false, grossVatInclusive: 500, ordinaryDiscount: 0 },
	])
	assert.equal(base.hasFood, false)
	assert.equal(base.grossVatInclusive, 0)
})
