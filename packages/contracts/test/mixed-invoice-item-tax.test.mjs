import assert from "node:assert/strict"
import test from "node:test"

import {
	CreateSalesInvoiceLineSchema,
	SalesInvoiceReceiptPreviewSchema,
} from "../dist/modules/v1/sales-invoice-official-receipt/sales-invoice-official-receipt.schema.js"

const line = {
	unit: "PCS",
	description: "Synthetic invoice item",
	quantity: "1",
	unitPrice: "100.00",
	discountAmount: "0.00",
	vatAmount: "0.00",
	netAmount: "100.00",
}
const lines = SalesInvoiceReceiptPreviewSchema.shape.lineItems

test("preview output preserves each saved item tax type independently of its VAT amount", () => {
	for (const taxType of ["vatable", "vat_exempt", "zero_rated", "non_vat", "out_of_scope"]) {
		assert.equal(lines.parse([{ ...line, taxType }])[0].taxType, taxType)
	}
})

test("missing legacy item classification remains missing or null instead of becoming exempt", () => {
	assert.equal(lines.parse([line])[0].taxType, undefined)
	assert.equal(lines.parse([{ ...line, taxType: null }])[0].taxType, null)
	assert.equal(lines.safeParse([{ ...line, taxType: "mixed" }]).success, false)
	assert.equal(lines.safeParse([{ ...line, taxType: "unknown" }]).success, false)
})

test("ordinary invoice callers cannot set the authoritative output tax classification", () => {
	const result = CreateSalesInvoiceLineSchema.parse({
		...line,
		taxConfigId: 1,
		taxType: "vat_exempt",
	})
	assert.equal(result.taxType, undefined)
	assert.equal(result.taxConfigId, 1)
})
