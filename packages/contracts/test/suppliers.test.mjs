import assert from "node:assert/strict"
import test from "node:test"

import {
	CreateSupplierSchema,
	UpdateSupplierSchema,
} from "../dist/modules/v1/suppliers/suppliers.schema.js"

const taxes = {
	taxpayerClassification: "Non-individual",
	vatRegistration: "NON-VAT",
	atc: "WI010",
	taxTypeCode: "PT",
}
test("supplier create and update contracts retain all tax fields and trim the supplier name", () => {
	assert.deepEqual(CreateSupplierSchema.parse({ name: "  Supplier  ", ...taxes }), {
		name: "Supplier",
		status: "Active",
		...taxes,
	})
	assert.deepEqual(UpdateSupplierSchema.parse({ id: 1, name: "  Renamed  ", ...taxes }), {
		id: 1,
		name: "Renamed",
		...taxes,
	})
})
test("supplier tax fields support explicit clears and omitted update values", () => {
	for (const value of [null, ""]) {
		const clear = Object.fromEntries(Object.keys(taxes).map(key => [key, value]))
		assert.deepEqual(UpdateSupplierSchema.parse({ id: 1, ...clear }), { id: 1, ...clear })
		assert.equal(CreateSupplierSchema.safeParse({ name: "Supplier", ...clear }).success, true)
	}
	assert.deepEqual(UpdateSupplierSchema.parse({ id: 1, name: "Renamed" }), {
		id: 1,
		name: "Renamed",
	})
})
test("supplier contracts reject blank names and overlong tax fields", () => {
	for (const schema of [CreateSupplierSchema, UpdateSupplierSchema]) {
		assert.equal(schema.safeParse({ id: 1, name: "   " }).success, false)
		for (const [key, length] of [
			["taxpayerClassification", 251],
			["vatRegistration", 51],
			["atc", 51],
			["taxTypeCode", 51],
		]) {
			assert.equal(
				schema.safeParse({ id: 1, name: "Supplier", [key]: "X".repeat(length) }).success,
				false
			)
		}
	}
})
