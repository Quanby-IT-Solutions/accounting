import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import { createRequire } from "node:module"
import { resolve } from "node:path"
import test from "node:test"
import vm from "node:vm"

import { loadContractModule } from "../lib/load-contract-module.mjs"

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
const { parseBuyerInvoiceQr, parseInvoiceQr, printedInvoiceId } = module.exports
const { invoiceDocumentQrSvg, normalizedInvoiceQrUrl } =
	loadContractModule("invoice-document-qr.ts")

const token = `p1_896_${"aB3".repeat(7)}x`
const url = `https://invoices.example.test/buyer-invoice/${token}`

test("the signed public code is printed, and only in its exact form", () => {
	assert.equal(normalizedInvoiceQrUrl(url), url)
	assert.match(invoiceDocumentQrSvg(url), /aria-label="Invoice QR code"/)
	for (const value of [
		`${url}x`,
		url.slice(0, -1),
		`${url}?next=1`,
		`${url}/pdf`,
		url.replace("p1_896", "p1_0"),
		url.replace("p1_", "b1q_"),
	])
		assert.equal(normalizedInvoiceQrUrl(value), null, value)
})

test("the printed code stays small enough for the printed size", () => {
	const size = value => Number(/viewBox="0 0 (\d+)/.exec(invoiceDocumentQrSvg(value))[1])
	// 45 modules in 56px (about 15mm) keeps each module near a third of a millimetre.
	assert.ok(size(`https://invoices.ph/buyer-invoice/${token}`) <= 45)
})

test("a staff scan of a printed code opens the invoice, not the customer page", () => {
	assert.equal(printedInvoiceId(token), 896)
	assert.equal(parseInvoiceQr(url), 896)
	assert.equal(parseBuyerInvoiceQr(url), null)
	const shared = "/buyer-invoice/aB_0123456789-abcdefghijklmnop"
	assert.equal(parseInvoiceQr(shared), null)
	assert.equal(parseBuyerInvoiceQr(shared), shared)
})
