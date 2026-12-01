import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import { createRequire } from "node:module"
import { resolve } from "node:path"
import test from "node:test"
import vm from "node:vm"

const root = resolve(import.meta.dirname, "../..")
const ts = createRequire(resolve(root, "package.json"))("typescript")
const contractsRequire = createRequire(resolve(root, "packages/contracts/package.json"))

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
				if (name === "qrcode") return contractsRequire("qrcode")
				throw new Error(`Unexpected import: ${name}`)
			},
		}
	)
	return module.exports
}

const link = load("packages/contracts/src/invoice-qr-link.ts")
const { invoiceQrSvg } = load("packages/contracts/src/invoice-qr-svg.ts")
const { buildReceiptDocumentMarkup, DEFAULT_RECEIPT_TEMPLATE } = load(
	"packages/contracts/src/receipt-template.ts"
)

const receipt = {
	documentNo: "SI-000042",
	invoiceId: 42,
	companyId: "company-a",
	branchId: "branch-a",
	terminalId: "terminal-a",
	sellerTin: "123-456-789-00000",
	sellerAddress: "Saved business address",
	customerName: "Sample Customer",
	transactionDate: "2026-10-27",
	salesType: "cash",
	description: "Sample sale",
	quantity: 1,
	unitPrice: 100,
	netAmount: 100,
	vatableSales: 100,
	outputVat: 12,
	totalAmountDue: 112,
	atpNo: "ATP-1",
	looseLeafPermitNo: "LL-1",
	approvedInclusiveSeries: "1-100",
}

test("the invoice document keeps the BIR face and adds a bottom-left scan code", () => {
	const url = link.documentInvoiceQrUrl(42, "https://app.example/books")
	assert.equal(url, "https://app.example/books/accounting/sales-invoice/scan/42")
	const svg = invoiceQrSvg(url)
	assert.match(svg, /^<svg xmlns="http:\/\/www.w3.org\/2000\/svg"/)
	assert.match(svg, /aria-label="QR code that opens this invoice"/)
	assert.equal(svg.includes("<script"), false)
	for (const templateType of [
		"vat_invoice",
		"non_vat_invoice",
		"vat_exempt_invoice",
		"vat_zero_rated_invoice",
		"non_vat_mixed_invoice",
	]) {
		const html = buildReceiptDocumentMarkup(
			receipt,
			{ ...DEFAULT_RECEIPT_TEMPLATE, templateType },
			svg
		)
		const scanAt = html.indexOf("qb-receipt-scan")
		const totalsAt = html.indexOf("TOTAL AMOUNT DUE")
		const complianceAt = html.indexOf("BIR AUTHORITY TO PRINT")
		assert.ok(scanAt > complianceAt, templateType)
		assert.ok(scanAt > totalsAt, templateType)
		assert.match(html, /PERMIT TO USE LOOSE LEAF NO\./)
		assert.match(html, /class="qb-receipt-scan-code"/)
	}
})

test("a payment receipt does not take the invoice scan code", () => {
	const html = buildReceiptDocumentMarkup(
		{ ...receipt, paymentDetails: { kind: "collection", method: "cash" } },
		{ ...DEFAULT_RECEIPT_TEMPLATE, templateType: "payment_receipt" },
		invoiceQrSvg("https://app.example/accounting/sales-invoice/scan/42")
	)
	assert.equal(html.includes("qb-receipt-scan"), false)
})

test("a document QR is omitted until the public app address is known", () => {
	assert.equal(link.documentInvoiceQrUrl(42, ""), "")
	assert.equal(link.documentInvoiceQrUrl(0, "https://app.example"), "")
})
