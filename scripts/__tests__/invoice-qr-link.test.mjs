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

const link = load("apps/web/features/sales-invoice-official-receipt/lib/invoice-qr-link.ts")
const { invoiceQrUrl, parseInvoiceQr, parseBuyerInvoiceQr, publicBuyerInvoiceUrl } = link
const buyerToken = "aB_0123456789-abcdefghijklmnop"

test("an invoice QR is a scan route for that id", () => {
	assert.equal(
		invoiceQrUrl("https://app.example", 42),
		"https://app.example/accounting/sales-invoice/scan/42"
	)
	assert.equal(parseInvoiceQr("https://other.example/accounting/sales-invoice/scan/42"), 42)
	assert.equal(parseInvoiceQr("/accounting/sales-invoice/scan/7"), 7)
	assert.equal(parseInvoiceQr("https://other.example/accounting/sales-invoice?invoice=42"), 42)
	assert.equal(parseInvoiceQr("/accounting/sales-invoice?invoice=7"), 7)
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

test("buyer QR links retain the server's token while making a loopback address phone-accessible", () => {
	assert.equal(
		publicBuyerInvoiceUrl(
			`http://localhost:3001/buyer-invoice/${buyerToken}`,
			"http://localhost:3001",
			"https://staging.example/books/"
		),
		`https://staging.example/books/buyer-invoice/${buyerToken}`
	)
	assert.equal(
		publicBuyerInvoiceUrl(
			`http://127.0.0.1:3001/books/buyer-invoice/${buyerToken}`,
			"https://staging.example",
			"https://production.example"
		),
		`https://staging.example/books/buyer-invoice/${buyerToken}`
	)
	assert.equal(
		publicBuyerInvoiceUrl(
			`http://[::1]:3001/buyer-invoice/${buyerToken}`,
			"https://staging.example",
			"https://staging.example/books"
		),
		`https://staging.example/books/buyer-invoice/${buyerToken}`
	)
	assert.equal(
		publicBuyerInvoiceUrl(
			`http://localhost:3001/buyer-invoice/${buyerToken}`,
			"http://localhost:3001"
		),
		`http://localhost:3001/buyer-invoice/${buyerToken}`
	)
})

test("an already public server-issued buyer URL is never moved to another app or base path", () => {
	const issued = `https://buyer.example/original-app/buyer-invoice/${buyerToken}`
	assert.equal(
		publicBuyerInvoiceUrl(issued, "http://localhost:3001", "https://configured.example/books"),
		issued
	)
	assert.equal(
		publicBuyerInvoiceUrl(issued, "https://buyer.example", "https://buyer.example/different-app"),
		issued
	)
})

test("a staff scan returns only a validated local buyer path from absolute or base-pathed QR links", () => {
	const local = `/buyer-invoice/${buyerToken}`
	assert.equal(parseBuyerInvoiceQr(local), local)
	assert.equal(parseBuyerInvoiceQr(`https://buyer.example/books${local}`), local)
	assert.equal(parseBuyerInvoiceQr(`/books${local}`), local)
	assert.equal(parseInvoiceQr(local), null)
	assert.equal(parseBuyerInvoiceQr("/accounting/sales-invoice/scan/42"), null)
})

for (const value of [
	"",
	"not a URL",
	"/buyer-invoice/42",
	`/buyer-invoice/${buyerToken}/pdf`,
	`javascript:alert(1)`,
	`data:text/plain,/buyer-invoice/${buyerToken}`,
	`//external.example/buyer-invoice/${buyerToken}`,
	`https://user:password@external.example/buyer-invoice/${buyerToken}`,
	`https://external.example/buyer-invoice/${buyerToken}?next=https://other.example`,
	`https://external.example/buyer-invoice/${buyerToken}#fragment`,
	`https://external.example/buyer-invoice/${"a".repeat(129)}`,
	`https://external.example/buyer-invoice/%2F${buyerToken}`,
]) {
	test(`unsafe or malformed buyer QR input is rejected: ${value.slice(0, 65)}`, () => {
		assert.equal(parseBuyerInvoiceQr(value), null)
		assert.equal(publicBuyerInvoiceUrl(value, "https://app.example"), null)
	})
}

test("untrusted configured URL credentials or fragments cannot alter a buyer link", () => {
	const issued = `http://localhost:3001/buyer-invoice/${buyerToken}`
	assert.equal(
		publicBuyerInvoiceUrl(
			issued,
			"http://localhost:3001",
			"https://user:password@public.example/books"
		),
		issued
	)
	assert.equal(
		publicBuyerInvoiceUrl(issued, "http://localhost:3001", "https://public.example/books#secret"),
		issued
	)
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
