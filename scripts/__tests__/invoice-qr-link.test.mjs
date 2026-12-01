import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import { createRequire } from "node:module"
import { resolve } from "node:path"
import test from "node:test"
import vm from "node:vm"

const root = resolve(import.meta.dirname, "../..")
const ts = createRequire(resolve(root, "package.json"))("typescript")

function load(path, imports = {}) {
	const module = { exports: {} }
	vm.runInNewContext(
		ts.transpileModule(readFileSync(resolve(root, path), "utf8"), {
			compilerOptions: {
				module: ts.ModuleKind.CommonJS,
				target: ts.ScriptTarget.ES2022,
				esModuleInterop: true,
			},
		}).outputText,
		{
			module,
			exports: module.exports,
			URL,
			require(name) {
				if (Object.hasOwn(imports, name)) return imports[name]
				throw new Error(`Unexpected import: ${name}`)
			},
		}
	)
	return module.exports
}

const link = load("packages/contracts/src/invoice-qr-link.ts")
const { invoiceQrUrl, parseInvoiceQr } = link

test("an invoice QR is a scan route for that id", () => {
	assert.equal(
		invoiceQrUrl("https://app.example", 42),
		"https://app.example/accounting/sales-invoice/scan/42"
	)
	assert.equal(parseInvoiceQr("https://other.example/accounting/sales-invoice/scan/42"), 42)
	assert.equal(parseInvoiceQr("/accounting/sales-invoice/scan/7"), 7)
	assert.equal(parseInvoiceQr("https://other.example/accounting/sales-invoice?invoice=42"), 42)
	assert.equal(parseInvoiceQr("/accounting/sales-invoice?invoice=7"), 7)
	assert.equal(
		link.documentInvoiceQrUrl(42, "https://app.example"),
		"https://app.example/accounting/sales-invoice/scan/42"
	)
})

test("a localhost invoice uses the public app address, including a base path", () => {
	assert.equal(
		invoiceQrUrl("http://localhost:3001", 9, "https://staging.example/books"),
		"https://staging.example/books/accounting/sales-invoice/scan/9"
	)
	assert.equal(
		invoiceQrUrl("https://staging.example", 9, "https://production.example"),
		"https://staging.example/accounting/sales-invoice/scan/9"
	)
	assert.equal(
		invoiceQrUrl("https://app.example", 9, "https://app.example/books/"),
		"https://app.example/books/accounting/sales-invoice/scan/9"
	)
})

test("a QR that is not an invoice link is rejected", () => {
	assert.equal(parseInvoiceQr("https://app.example/accounting/customers?invoice=1"), null)
	assert.equal(parseInvoiceQr("https://app.example/accounting/sales-invoice?invoice=0"), null)
	assert.equal(parseInvoiceQr("/accounting/sales-invoice/scan/0"), null)
	assert.equal(parseInvoiceQr("not a link"), null)
	assert.equal(parseInvoiceQr(""), null)
})

test("the scan route opens the invoice modal query", async () => {
	let destination = ""
	const page = load("apps/web/app/(site)/(workspace)/accounting/sales-invoice/scan/[id]/page.tsx", {
		"next/navigation": {
			redirect(path) {
				destination = path
				throw new Error("REDIRECT")
			},
		},
		"@/features/sales-invoice-official-receipt/lib/invoice-qr-link": link,
	})
	await assert.rejects(page.default({ params: Promise.resolve({ id: "42" }) }), /REDIRECT/)
	assert.equal(destination, "/accounting/sales-invoice?invoice=42")
	destination = ""
	await assert.rejects(page.default({ params: Promise.resolve({ id: "0" }) }), /REDIRECT/)
	assert.equal(destination, "/accounting/sales-invoice")
})
