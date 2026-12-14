import assert from "node:assert/strict"
import test from "node:test"

import {
	InvoiceSourceSchema,
	ListSalesInvoicesSchema,
	SalesInvoiceSchema,
} from "../dist/modules/v1/sales-invoice-official-receipt/sales-invoice-official-receipt.schema.js"

test("the register's paging, date and source filters are optional and bounded (INV-1)", () => {
	assert.equal(
		ListSalesInvoicesSchema.safeParse({}).success,
		true,
		"the old list input still works"
	)
	assert.equal(
		ListSalesInvoicesSchema.safeParse({
			limit: 25,
			offset: 50,
			from: "2026-12-01",
			to: "2026-12-10",
			source: "historical",
			search: "0001",
		}).success,
		true
	)
	for (const bad of [
		{ limit: 0 },
		{ limit: 101 },
		{ offset: -1 },
		{ source: "paper" },
		{ from: "12/01/2026" },
	])
		assert.equal(ListSalesInvoicesSchema.safeParse(bad).success, false, JSON.stringify(bad))
	assert.deepEqual(InvoiceSourceSchema.options, ["electronic", "draft", "historical", "manual"])
})

test("source and buyerName are optional on every invoice, so older answers still parse", () => {
	const shape = SalesInvoiceSchema.shape
	assert.equal(shape.source.safeParse(undefined).success, true)
	assert.equal(shape.source.safeParse("draft").success, true)
	assert.equal(shape.buyerName.safeParse(null).success, true)
	assert.equal(shape.buyerName.safeParse(undefined).success, true)
})
