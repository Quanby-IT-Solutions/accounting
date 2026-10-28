import assert from "node:assert/strict"
import test from "node:test"

import {
	ReceiptTemplateSchema,
	UpdateReceiptTemplateSchema,
} from "../dist/modules/v1/sales-invoice-official-receipt/sales-invoice-official-receipt.schema.js"
import {
	DEFAULT_RECEIPT_TEMPLATE,
	formatInvoiceNumber,
	sanitizeReceiptTemplate,
} from "../dist/receipt-template.js"

test("invoice numbers use the chosen length and support twelve-digit serial values", () => {
	assert.equal(formatInvoiceNumber(1), "000001")
	assert.equal(formatInvoiceNumber(105, 8), "00000105")
	assert.equal(formatInvoiceNumber(1, 12), "000000000001")
	assert.equal(formatInvoiceNumber(999_999_999_999, 12), "999999999999")
	assert.throws(() => formatInvoiceNumber(1_000_000, 6), /exceeds the configured 6-digit/)
	assert.throws(() => formatInvoiceNumber(1_000_000_000_000, 12), /999,999,999,999/)
})

test("template contracts accept only whole digit counts between six and twelve", () => {
	const input = { ...DEFAULT_RECEIPT_TEMPLATE, companyId: "company", brandName: "Company" }
	for (const digits of [6, 7, 8, 9, 10, 11, 12]) {
		assert.equal(
			UpdateReceiptTemplateSchema.parse({ ...input, invoiceNumberDigits: digits })
				.invoiceNumberDigits,
			digits
		)
	}
	for (const digits of [5, 13, 6.5, "8", null, true, NaN]) {
		assert.equal(
			UpdateReceiptTemplateSchema.safeParse({ ...input, invoiceNumberDigits: digits }).success,
			false
		)
		assert.equal(ReceiptTemplateSchema.shape.invoiceNumberDigits.safeParse(digits).success, false)
		assert.throws(() => formatInvoiceNumber(1, digits), /whole number from 6 to 12/)
	}
	const { invoiceNumberDigits, ...legacyInput } = input
	assert.equal(UpdateReceiptTemplateSchema.parse(legacyInput).invoiceNumberDigits, undefined)
})

test("legacy or invalid cached templates use six digits while valid choices survive sanitizing", () => {
	assert.equal(sanitizeReceiptTemplate({}).invoiceNumberDigits, 6)
	assert.equal(sanitizeReceiptTemplate({ invoiceNumberDigits: 12 }).invoiceNumberDigits, 12)
	assert.equal(sanitizeReceiptTemplate({ invoiceNumberDigits: 13 }).invoiceNumberDigits, 6)
})
