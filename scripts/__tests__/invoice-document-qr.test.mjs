import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import { resolve } from "node:path"
import test from "node:test"
import vm from "node:vm"

import { loadContractModule } from "../lib/load-contract-module.mjs"

const root = resolve(import.meta.dirname, "../..")
const { normalizedInvoiceQrUrl, invoiceDocumentQrSvg } =
	loadContractModule("invoice-document-qr.ts")
const {
	buildReceiptDocumentMarkup,
	buildReceiptExportHtml,
	DEFAULT_RECEIPT_TEMPLATE,
	RECEIPT_DOCUMENT_CSS,
} = loadContractModule("receipt-template.ts")
const url = "https://invoices.example.test/accounting/sales-invoice/scan/42"
const receipt = {
	documentNo: "BR-000042",
	companyId: "company-a",
	branchId: "2",
	terminalId: "1",
	customerName: "Synthetic buyer",
	transactionDate: "2026-12-03",
	salesType: "credit",
	description: "Example item",
	quantity: 1,
	unitPrice: 112,
	grossAmount: 112,
	discountAmount: 0,
	vatableSales: 100,
	outputVat: 12,
	netAmount: 112,
}
const templates = [
	"vat_invoice",
	"non_vat_invoice",
	"vat_exempt_invoice",
	"vat_zero_rated_invoice",
	"non_vat_mixed_invoice",
]

function modulesFromSvg(svg) {
	const size = Number(/viewBox="0 0 (\d+) \d+"/.exec(svg)[1])
	const modules = Array.from({ length: size }, () => Array(size).fill(false))
	const commands = [...svg.matchAll(/M(\d+),(\d+)h(\d+)v1h-\d+z/g)]
	assert.ok(commands.length > 0)
	for (const [, x, y, length] of commands)
		for (let offset = 0; offset < Number(length); offset++)
			modules[Number(y)][Number(x) + offset] = true
	return modules
}

test("invoice QR URLs accept only bounded absolute authenticated scan routes", () => {
	for (const value of [
		url,
		"http://localhost:3001/application/accounting/sales-invoice/scan/1",
		"https://example.test/app-v1/site/accounting/sales-invoice/scan/9007199254740991",
	])
		assert.equal(normalizedInvoiceQrUrl(value), value)
	assert.equal(normalizedInvoiceQrUrl(` ${url} `), url)
})

test("the exact URL length bound encodes and longer input is rejected", () => {
	const prefix = "https://example.test/"
	const suffix = "/accounting/sales-invoice/scan/42"
	const maximum = prefix + "a".repeat(1024 - prefix.length - suffix.length) + suffix
	assert.equal(maximum.length, 1024)
	assert.equal(normalizedInvoiceQrUrl(maximum), maximum)
	assert.match(invoiceDocumentQrSvg(maximum), /^<svg /)
	assert.equal(normalizedInvoiceQrUrl(maximum.replace("/scan/42", "/scan/424")), null)
})

for (const value of [
	undefined,
	null,
	42,
	{},
	"",
	"javascript:alert(1)",
	"data:image/svg+xml,<svg onload='x'/>",
	"ftp://example.test/accounting/sales-invoice/scan/42",
	"/accounting/sales-invoice/scan/42",
	"https://user:secret@example.test/accounting/sales-invoice/scan/42",
	"https://@example.test/accounting/sales-invoice/scan/42",
	`${url}?token=secret`,
	`${url}?`,
	`${url}#fragment`,
	`${url}#`,
	`${url}/extra`,
	`${url}/`,
	url.replace("42", "0"),
	url.replace("42", "-1"),
	url.replace("42", "04"),
	url.replace("42", "9007199254740992"),
	url.replace("/scan/42", "?invoice=42"),
	"https://example.test/buyer-invoice/abcdefghijklmnopqrstuvwxyz",
	url.replace("/scan/42", "/scan/%34%32"),
	url.replace("/scan/42", "/scan/4\n2"),
	"https://example.test\\accounting/sales-invoice/scan/42",
	`https://example.test/${"a".repeat(1024)}/accounting/sales-invoice/scan/42`,
])
	test(`unsafe or unsupported QR target is omitted: ${String(value).slice(0, 80)}`, () => {
		assert.equal(normalizedInvoiceQrUrl(value), null)
		assert.equal(invoiceDocumentQrSvg(value), "")
		const html = buildReceiptDocumentMarkup(
			{ ...receipt, invoiceQrUrl: value },
			DEFAULT_RECEIPT_TEMPLATE
		)
		assert.doesNotMatch(html, /<svg|class="qb-receipt-invoice-qr"/)
	})

for (const templateType of templates)
	test(`${templateType} places the invoice QR below the received amount in HTML and PDF markup`, () => {
		const template = { ...DEFAULT_RECEIPT_TEMPLATE, templateType, footerHtml: "SAVED FOOTER" }
		for (const render of [buildReceiptDocumentMarkup, buildReceiptExportHtml]) {
			const html = render({ ...receipt, invoiceQrUrl: url }, template)
			assert.equal((html.match(/class="qb-receipt-invoice-qr"/g) || []).length, 1)
			assert.equal((html.match(/<svg /g) || []).length, 1)
			assert.doesNotMatch(html, /View invoice · Sign-in required/)
			const received = html.indexOf("Received the amount of")
			const qr = html.indexOf('class="qb-receipt-invoice-qr"')
			const rightSummary = html.indexOf('class="qb-receipt-right-summary"')
			const compliance = html.indexOf('class="qb-receipt-compliance')
			assert.ok(received > html.indexOf('class="qb-receipt-left-summary"'))
			assert.ok(qr > received && qr < rightSummary, "QR belongs below the left acknowledgement")
			assert.ok(compliance > rightSummary, "compliance remains after both summaries")
			assert.match(
				html,
				/Received the amount of<\/label>\s*<div class="qb-receipt-sign-line"><\/div>\s*<section class="qb-receipt-invoice-qr">/
			)
			assert.doesNotMatch(html, /class="qb-receipt-qr-footer"/)
			assert.doesNotMatch(html, /src="https?:|<script|onload=|buyer-invoice\//i)
			assert.ok(html.includes(invoiceDocumentQrSvg(url)))
			assert.equal(html.includes("BR-000042"), true)
		}
	})

test("drafts, payment receipts and absent URLs preserve their prior document markup", () => {
	for (const templateType of [...templates, "payment_receipt"]) {
		const template = { ...DEFAULT_RECEIPT_TEMPLATE, templateType }
		const base = buildReceiptDocumentMarkup(receipt, template)
		assert.equal(
			buildReceiptDocumentMarkup({ ...receipt, invoiceQrUrl: undefined }, template),
			base
		)
		assert.equal(buildReceiptDocumentMarkup({ ...receipt, invoiceQrUrl: "" }, template), base)
		for (const flags of [{ isDraft: true }, { documentStatus: "draft" }])
			assert.equal(
				buildReceiptDocumentMarkup({ ...receipt, ...flags, invoiceQrUrl: url }, template),
				buildReceiptDocumentMarkup({ ...receipt, ...flags }, template)
			)
		if (templateType === "payment_receipt")
			assert.equal(buildReceiptDocumentMarkup({ ...receipt, invoiceQrUrl: url }, template), base)
	}
})

test("SVG has four light modules on each side and matches the existing installed QR encoder", () => {
	const installed = readFileSync(
		resolve(root, "apps/web/node_modules/qrcode.react/lib/index.js"),
		"utf8"
	)
	const start = installed.indexOf("var qrcodegen;")
	const end = installed.indexOf("var qrcodegen_default = qrcodegen;", start)
	const context = {}
	vm.runInNewContext(installed.slice(start, end) + ";this.encoder=qrcodegen", context)
	for (const value of [
		url,
		"https://example.test/application/accounting/sales-invoice/scan/123456789",
		"https://example.test/" + "a".repeat(220) + "/accounting/sales-invoice/scan/42",
	]) {
		const svg = invoiceDocumentQrSvg(value)
		const actual = modulesFromSvg(svg)
		const expected = context.encoder.QrCode.encodeText(value, context.encoder.QrCode.Ecc.MEDIUM)
		assert.equal(actual.length, expected.size + 8)
		for (let y = 0; y < actual.length; y++)
			for (let x = 0; x < actual.length; x++)
				assert.equal(actual[y][x], expected.getModule(x - 4, y - 4), `module ${x},${y}`)
		assert.match(svg, /width="56" height="56"/)
		assert.match(svg, /fill="#fff"/)
		assert.match(svg, /fill="#000"/)
		assert.doesNotMatch(
			svg,
			/<image|href=|https?:\/\/(?!www\.w3\.org)|style=|script|foreignObject/i
		)
		assert.equal(invoiceDocumentQrSvg(value), svg, "rendering is deterministic")
	}
})

test("paid acknowledgements keep the recorded amount above the QR", () => {
	for (const templateType of templates) {
		const html = buildReceiptDocumentMarkup(
			{ ...receipt, invoiceQrUrl: url, paymentRecorded: true, amountPaid: 112 },
			{ ...DEFAULT_RECEIPT_TEMPLATE, templateType }
		)
		assert.match(
			html,
			/Payment already made<\/label>\s*<div class="qb-receipt-paid-amount">112\.00<\/div>\s*<section class="qb-receipt-invoice-qr">/
		)
	}
})

test("QR positioning keeps the received amount and printable QR together at the hard left", () => {
	assert.match(
		RECEIPT_DOCUMENT_CSS,
		/\.qb-receipt-left-summary:has\(\.qb-receipt-invoice-qr\)\s*\{[^}]*display: flex;[^}]*flex-direction: column;/
	)
	assert.match(
		RECEIPT_DOCUMENT_CSS,
		/\.qb-receipt-received:has\(\.qb-receipt-invoice-qr\)\s*\{[^}]*display: flex;[^}]*flex-direction: column;[^}]*flex: 1 0 auto;[^}]*break-inside: avoid;[^}]*page-break-inside: avoid;/
	)
	assert.match(
		RECEIPT_DOCUMENT_CSS,
		/\.qb-receipt-invoice-qr\s*\{[^}]*break-inside: avoid;[^}]*justify-content: flex-start;/
	)
	assert.match(
		RECEIPT_DOCUMENT_CSS,
		/\.qb-receipt-received \.qb-receipt-invoice-qr\s*\{[^}]*margin-top: auto;[^}]*margin-left: -18px;/
	)
	assert.match(
		RECEIPT_DOCUMENT_CSS,
		/\.qb-receipt-invoice-qr svg\s*\{[^}]*width: 56px;[^}]*height: 56px;/
	)
})
