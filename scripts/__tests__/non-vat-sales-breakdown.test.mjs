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
		{ compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }
	).outputText,
	{ module, exports: module.exports }
)
const {
	deriveRecordedNonVatSalesBreakdown,
	buildReceiptDocumentMarkup,
	buildReceiptExportHtml,
	DEFAULT_RECEIPT_TEMPLATE,
	officialInvoiceTemplateType,
} = module.exports
const facts = {
	sellerVatRegistrationType: "non_vat",
	lines: [
		{ taxType: "non_vat", netAmount: "1000.00", vatAmount: "0.00" },
		{ taxType: "vat_exempt", netAmount: "120.00", vatAmount: "0.00" },
	],
	netAmount: "1120.00",
	vatableSales: "0.00",
	vatAmount: "0.00",
	zeroRatedSales: "0.00",
}

test("saved NON-VAT lines split SSPT and exempt revenue without adding a buyer tax", () => {
	const before = JSON.stringify(facts)
	const split = deriveRecordedNonVatSalesBreakdown(facts)
	assert.equal(split.nonVatSales, "1000.00")
	assert.equal(split.exemptSales, "120.00")
	assert.equal(JSON.stringify(facts), before)
})

test("saved discounted revenue reconciles in cents before withholding or collections", () => {
	const split = deriveRecordedNonVatSalesBreakdown({
		...facts,
		lines: [
			{ taxType: "non_vat", netAmount: "0.10", vatAmount: 0 },
			{ taxType: "non_vat", netAmount: "0.20", vatAmount: "0.0000" },
			{ taxType: "out_of_scope", netAmount: "108.0000", vatAmount: 0 },
		],
		netAmount: "108.30",
		withholdingTax: "2.00",
		totalAmountDue: "106.30",
		amountPaid: "50.00",
	})
	assert.equal(split.nonVatSales, "0.30")
	assert.equal(split.exemptSales, "108.00")
})

for (const taxType of ["non_vat", "vat_exempt", "out_of_scope"]) {
	test(`${taxType} alone retains an explicit zero for the other sales category`, () => {
		const split = deriveRecordedNonVatSalesBreakdown({
			...facts,
			lines: [{ taxType, netAmount: "1120.00", vatAmount: 0 }],
		})
		assert.equal(split.nonVatSales, taxType === "non_vat" ? "1120.00" : "0.00")
		assert.equal(split.exemptSales, taxType === "non_vat" ? "0.00" : "1120.00")
	})
}

for (const [name, override] of [
	["VAT-registered seller", { sellerVatRegistrationType: "vat" }],
	["unknown saved registration", { sellerVatRegistrationType: undefined }],
	["unconfigured saved registration", { sellerVatRegistrationType: "unconfigured" }],
	["no lines", { lines: [] }],
	["unknown classification", { lines: [{ netAmount: "1120.00", vatAmount: 0 }] }],
	[
		"mixed line classification",
		{ lines: [{ taxType: "mixed", netAmount: "1120.00", vatAmount: 0 }] },
	],
	[
		"zero-rated VAT line",
		{ lines: [{ taxType: "zero_rated", netAmount: "1120.00", vatAmount: 0 }] },
	],
	["unknown line VAT", { lines: [{ taxType: "non_vat", netAmount: "1120.00" }] }],
	[
		"positive line VAT",
		{ lines: [{ taxType: "non_vat", netAmount: "1120.00", vatAmount: "0.01" }] },
	],
	["unknown header VAT", { vatAmount: undefined }],
	["positive header VAT", { vatAmount: "0.01" }],
	["positive VATable base", { vatableSales: "0.01" }],
	["positive zero-rated base", { zeroRatedSales: "0.01" }],
	["missing saved total", { netAmount: undefined }],
	["mismatched header total", { netAmount: "1119.99" }],
]) {
	test(`${name} cannot fabricate a two-category breakdown`, () => {
		assert.equal(deriveRecordedNonVatSalesBreakdown({ ...facts, ...override }), undefined)
	})
}

for (const netAmount of [undefined, null, "", "invalid", "-1.00", "1120.001", Infinity, NaN]) {
	test(`invalid recorded money ${String(netAmount)} is not silently converted to zero`, () => {
		assert.equal(
			deriveRecordedNonVatSalesBreakdown({
				...facts,
				lines: [{ taxType: "non_vat", netAmount, vatAmount: 0 }],
			}),
			undefined
		)
	})
}

const receipt = {
	documentNo: "000001",
	documentLabel: "Sales Invoice",
	companyId: "synthetic-company",
	branchId: "1",
	terminalId: "1",
	sellerVatRegistrationType: "non_vat",
	taxTreatment: "mixed",
	vatAndPercentageTaxExempt: false,
	customerName: "Synthetic Customer",
	transactionDate: "2026-11-28",
	salesType: "credit",
	description: "Percentage Tax and exempt sales",
	quantity: 1,
	unitPrice: 1120,
	grossAmount: 1120,
	discountAmount: 0,
	vatableSales: 0,
	vatExemptSales: 1120,
	nonVatSales: 1000,
	exemptSales: 120,
	vatZeroRatedSales: 0,
	outputVat: 0,
	netAmount: 1120,
	totalAmountDue: 1120,
}

for (const templateType of [
	"vat_invoice",
	"non_vat_invoice",
	"vat_exempt_invoice",
	"vat_zero_rated_invoice",
	"non_vat_mixed_invoice",
]) {
	test(`${templateType} keeps the source NON-VAT split in preview and print export`, () => {
		for (const render of [buildReceiptDocumentMarkup, buildReceiptExportHtml]) {
			const html = render(receipt, {
				...DEFAULT_RECEIPT_TEMPLATE,
				templateType,
				sellerVatRegistrationType: "vat",
				showVatBreakdown: false,
			})
			assert.match(html, /NON-VAT REG TIN/)
			assert.match(html, /Sales Subject to<br \/>Percentage Tax \(SSPT\)<\/th><td>1,000\.00<\/td>/)
			assert.match(html, /Exempt Sales<\/th><td>120\.00<\/td>/)
			assert.ok(html.indexOf("Percentage Tax (SSPT)") < html.indexOf("Exempt Sales</th>"))
			assert.match(html, /TOTAL AMOUNT DUE<\/th><td>1,120\.00<\/td>/)
			assert.ok(!html.includes('class="qb-receipt-exempt-legend"'))
		}
	})
}

test("a pending calculation does not display either sales bucket as a confirmed zero", () => {
	const html = buildReceiptDocumentMarkup(
		{ ...receipt, nonVatSales: 0, exemptSales: 0, calculationComplete: false },
		DEFAULT_RECEIPT_TEMPLATE
	)
	assert.match(html, /Percentage Tax \(SSPT\)<\/th><td>Pending<\/td>/)
	assert.match(html, /Exempt Sales<\/th><td>Pending<\/td>/)
})

test("a non-VAT seller with SSPT and exempt lines uses the mixed invoice and prints both amounts", () => {
	const lines = [
		{
			description: "SSPT goods",
			quantity: 1,
			unitPrice: 1000,
			amount: 1000,
			taxType: "non_vat",
			vatAmount: 0,
		},
		{
			description: "Sec. 109 exempt goods",
			quantity: 1,
			unitPrice: 500,
			amount: 500,
			taxType: "vat_exempt",
			vatAmount: 0,
		},
	]
	assert.equal(
		officialInvoiceTemplateType({ sellerVatRegistrationType: "non_vat", lines }),
		"non_vat_mixed_invoice"
	)
	assert.equal(
		officialInvoiceTemplateType({ sellerVatRegistrationType: "non_vat", lines: [lines[0]] }),
		"non_vat_invoice"
	)
	assert.equal(
		officialInvoiceTemplateType({ sellerVatRegistrationType: "vat", lines }),
		"vat_invoice"
	)
	const html = buildReceiptDocumentMarkup(
		{
			...receipt,
			grossAmount: 1500,
			unitPrice: 1500,
			netAmount: 1500,
			totalAmountDue: 1500,
			vatExemptSales: 500,
			nonVatSales: 1000,
			exemptSales: 500,
			lineItems: lines,
		},
		{
			...DEFAULT_RECEIPT_TEMPLATE,
			templateType: "non_vat_mixed_invoice",
			sellerVatRegistrationType: "non_vat",
		}
	)
	assert.ok(html.includes("MIXED SALES TRANSACTION"))
	assert.match(html, /Percentage Tax \(SSPT\)<\/th><td>1,000\.00<\/td>/)
	assert.match(html, /Exempt Sales<\/th><td>500\.00<\/td>/)
	assert.ok(!html.includes("VATable Sales"))
	assert.ok(!html.includes(">Add: VAT<"))
	assert.ok(!html.includes("VAT Amount"))
	assert.ok(!html.includes("Operated by"))
	assert.ok(!html.includes("Tax treatment: MIXED TAX TREATMENTS"))
	assert.ok(!html.includes("Less: Discount"))
	assert.ok(!html.includes("Less: VAT"))
	assert.ok(!html.includes("Zero-Rated Sales"))
	assert.match(html, /NON-VAT REG TIN/)
	assert.match(html, /THIS DOCUMENT IS NOT VALID FOR CLAIM OF INPUT TAX/)
	assert.match(html, /qb-receipt-header/)
	assert.match(html, /qb-receipt-sold-to/)
	assert.match(html, /qb-receipt-lines/)
	assert.match(html, /qb-receipt-totals/)
})

test("a plain non-VAT invoice uses the VAT face without a mixed subtitle or a zero discount", () => {
	const html = buildReceiptDocumentMarkup(
		{
			...receipt,
			taxTreatment: "mixed",
			nonVatSales: 1500,
			exemptSales: 0,
			discountAmount: 0,
			statutoryDiscountAmount: 0,
			scPwdDiscount: 0,
		},
		{
			...DEFAULT_RECEIPT_TEMPLATE,
			templateType: "non_vat_invoice",
			sellerVatRegistrationType: "non_vat",
			footerHtml: "<p>INTERNAL QA TEST — synthetic transactions only.</p>",
		}
	)
	assert.ok(!html.includes("MIXED SALES TRANSACTION"))
	assert.ok(!html.includes("Tax treatment: MIXED TAX TREATMENTS"))
	assert.ok(!html.includes("Operated by"))
	assert.ok(!html.includes("INTERNAL QA TEST"))
	assert.ok(!html.includes("Less: Discount"))
	assert.ok(!html.includes("VATable Sales"))
	assert.ok(!html.includes("Less: VAT"))
	assert.match(html, /Percentage Tax \(SSPT\)<\/th><td>1,500\.00<\/td>/)
	assert.match(html, /Exempt Sales<\/th><td>0\.00<\/td>/)
	assert.match(html, /Less: Creditable Withholding Tax \(CWT\)/)
})

test("a legacy invoice without a verified split keeps its combined amount unclassified", () => {
	const html = buildReceiptDocumentMarkup(
		{ ...receipt, nonVatSales: undefined, exemptSales: undefined },
		DEFAULT_RECEIPT_TEMPLATE
	)
	assert.match(html, /Non-VAT Sales<\/th><td>1,120\.00<\/td>/)
	assert.ok(!html.includes("Percentage Tax (SSPT)"))
	assert.ok(!html.includes("Exempt Sales</th>"))
})
