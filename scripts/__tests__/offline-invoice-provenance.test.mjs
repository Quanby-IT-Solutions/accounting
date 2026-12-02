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
		readFileSync(resolve(root, "packages/contracts/src/receipt-template.ts"), "utf8"),
		{
			compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
		}
	).outputText,
	{ module, exports: module.exports }
)
const { buildReceiptDocumentMarkup, buildReceiptExportHtml, DEFAULT_RECEIPT_TEMPLATE } =
	module.exports
const reference = "OFF-20261128-153045123-E4F156D2657C4B0180A9B49A8D0A1320"
const timestamp = "2026-11-28T07:30:45.123Z"
const receipt = {
	documentNo: "000042",
	documentLabel: "Sales Invoice",
	companyId: "synthetic-company",
	branchId: "1",
	terminalId: "1",
	sellerVatRegistrationType: "vat",
	taxTreatment: "mixed",
	customerName: "Synthetic Customer",
	transactionDate: "2026-11-28",
	salesType: "credit",
	description: "Synthetic sale",
	quantity: 1,
	unitPrice: 1820,
	grossAmount: 1820,
	discountAmount: 0,
	vatableSales: 1000,
	vatExemptSales: 500,
	vatZeroRatedSales: 200,
	outputVat: 120,
	netAmount: 1820,
	totalAmountDue: 1820,
	calculationComplete: true,
	offlineReference: reference,
	offlineCreatedAt: timestamp,
}

for (const templateType of [
	"vat_invoice",
	"non_vat_invoice",
	"vat_exempt_invoice",
	"vat_zero_rated_invoice",
	"non_vat_mixed_invoice",
]) {
	test(`${templateType} preserves the device draft reference alongside the final official number`, () => {
		const before = JSON.stringify(receipt)
		for (const render of [buildReceiptDocumentMarkup, buildReceiptExportHtml]) {
			const html = render(receipt, { ...DEFAULT_RECEIPT_TEMPLATE, templateType })
			assert.ok(html.includes("<strong>Offline draft reference</strong>"))
			assert.ok(html.includes(`<span class="qb-receipt-offline-reference">${reference}</span>`))
			assert.ok(html.includes("<strong>Captured on device</strong>"))
			assert.ok(html.includes("28 Nov 2026, 15:30:45 PHT"))
			assert.ok(html.includes("<span>Invoice No.</span> 000042"))
			assert.ok(html.includes('class="qb-receipt-title-main">INVOICE</span>'))
			assert.match(html, /TOTAL AMOUNT DUE<\/th><td>1,820\.00<\/td>/)
			assert.ok(html.includes("VATable Sales</th><td>1,000.00</td>"))
		}
		assert.equal(JSON.stringify(receipt), before)
	})
}

test("PHT conversion preserves the correct local date at a UTC year boundary", () => {
	const html = buildReceiptDocumentMarkup(
		{
			...receipt,
			offlineReference: reference.replace("20261128-153045123", "20270101-000000001"),
			offlineCreatedAt: "2026-12-31T16:00:00.001Z",
		},
		DEFAULT_RECEIPT_TEMPLATE
	)
	assert.ok(html.includes("01 Jan 2027, 00:00:00 PHT"))
	assert.ok(html.includes("<span>Invoice No.</span> 000042"))
})

test("missing, malformed or inconsistent saved provenance is not fabricated for older invoices", () => {
	for (const change of [
		{ offlineReference: undefined, offlineCreatedAt: undefined },
		{ offlineReference: null, offlineCreatedAt: null },
		{ offlineReference: undefined },
		{ offlineCreatedAt: undefined },
		{ offlineReference: "" },
		{ offlineReference: ` ${reference}` },
		{ offlineReference: `${reference} ` },
		{ offlineReference: reference.slice(0, -1) },
		{ offlineReference: `${reference}A` },
		{ offlineReference: reference.toLowerCase() },
		{ offlineReference: "<script>bad</script>" },
		{ offlineCreatedAt: "bad" },
		{ offlineCreatedAt: "infinity" },
		{ offlineCreatedAt: "2026-11-28T07:30:45Z" },
		{ offlineCreatedAt: "2026-11-28T15:30:45.123+08:00" },
		{ offlineCreatedAt: "2026-02-30T07:30:45.123Z" },
		{ offlineCreatedAt: "2026-11-28T07:30:46.123Z" },
		{ offlineCreatedAt: "2026-11-28T07:30:45.124Z" },
	]) {
		const html = buildReceiptDocumentMarkup({ ...receipt, ...change }, DEFAULT_RECEIPT_TEMPLATE)
		assert.ok(!html.includes('<div class="qb-receipt-offline-provenance">'), JSON.stringify(change))
		assert.ok(!html.includes("<script>bad</script>"))
		assert.ok(html.includes("<span>Invoice No.</span> 000042"))
	}
})

test("draft status retains recorded provenance without changing the invoice heading or provisional reference", () => {
	const html = buildReceiptDocumentMarkup(
		{ ...receipt, isDraft: true, documentStatus: "draft" },
		DEFAULT_RECEIPT_TEMPLATE
	)
	assert.ok(html.includes(reference))
	assert.ok(html.includes("<strong>Offline draft reference</strong>"))
	assert.ok(html.includes("<span>Invoice No.</span> 000042"))
})

test("new receipt renders describe device capture without claiming offline issuance or changing saved data", () => {
	const saved = {
		...receipt,
		offlineProvisionalNumber: "000017",
		offlineProvisionalIssuedAt: timestamp,
	}
	const before = JSON.stringify(saved)
	for (const render of [buildReceiptDocumentMarkup, buildReceiptExportHtml]) {
		const html = render(saved, DEFAULT_RECEIPT_TEMPLATE)
		assert.ok(html.includes("Captured offline with local draft reference 000017"))
		assert.ok(html.includes("28 Nov 2026 15:30:45 PHT"))
		assert.doesNotMatch(html, /Issued offline|renumbered/i)
		assert.ok(html.includes("<span>Invoice No.</span> 000042"))
	}
	assert.equal(JSON.stringify(saved), before)
})
