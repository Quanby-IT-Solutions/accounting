import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import { createRequire } from "node:module"
import { resolve } from "node:path"
import test from "node:test"
import vm from "node:vm"

const root = resolve(import.meta.dirname, "../..")
const ts = createRequire(resolve(root, "package.json"))("typescript")
const module = { exports: {} }
vm.runInNewContext(
	ts.transpileModule(
		readFileSync(
			resolve(root, "apps/web/features/sales-invoice-official-receipt/lib/invoice-qr-link.ts"),
			"utf8"
		),
		{ compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }
	).outputText,
	{ module, exports: module.exports, URL }
)
const { invoiceQrUrl, parseInvoiceQr } = module.exports

test("an invoice QR is the sales invoice page for that id", () => {
	assert.equal(
		invoiceQrUrl("https://app.example", 42),
		"https://app.example/accounting/sales-invoice?invoice=42"
	)
	assert.equal(parseInvoiceQr("https://other.example/accounting/sales-invoice?invoice=42"), 42)
	assert.equal(parseInvoiceQr("/accounting/sales-invoice?invoice=7"), 7)
})

test("a QR that is not an invoice link is rejected", () => {
	assert.equal(parseInvoiceQr("https://app.example/accounting/customers?invoice=1"), null)
	assert.equal(parseInvoiceQr("https://app.example/accounting/sales-invoice?invoice=0"), null)
	assert.equal(parseInvoiceQr("not a link"), null)
	assert.equal(parseInvoiceQr(""), null)
})
