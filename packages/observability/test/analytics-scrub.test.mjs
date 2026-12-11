import assert from "node:assert/strict"
import test from "node:test"

import { scrubEventProperties } from "../dist/index.js"

test("analytics properties keep no emails, TINs, amounts, invoice numbers or personal values in URLs", () => {
	const out = scrubEventProperties({
		$current_url:
			"https://einvoice.example/accounting/sales-invoice?search=123-456-789-000&q=a%40b.example&page=2",
		$pathname: "/buyer-invoice/abc-token",
		email: "a@b.example",
		buyerTin: "123-456-789-000",
		totalAmount: "1120.00",
		vatAmount: "120.00",
		invoiceNo: "000123",
		note: "customer 123 456 789 asked",
		nested: { grand_total: "5" },
		feature: "invoice-list",
		count: 3,
	})
	assert.equal(
		out.$current_url,
		"https://einvoice.example/accounting/sales-invoice?search=[redacted]&q=[redacted]&page=2"
	)
	assert.equal(out.$pathname, "/buyer-invoice/[redacted]")
	for (const key of ["email", "buyerTin", "totalAmount", "vatAmount", "invoiceNo"])
		assert.equal(out[key], "[redacted]", key)
	assert.equal(out.note, "customer [redacted] asked")
	assert.equal(out.nested.grand_total, "[redacted]")
	assert.equal(out.feature, "invoice-list")
	assert.equal(out.count, 3)
})
