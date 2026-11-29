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
	isVatAndPercentageTaxExemptSale,
	buildReceiptDocumentMarkup,
	buildReceiptExportHtml,
	DEFAULT_RECEIPT_TEMPLATE,
} = module.exports
const facts = {
	sellerVatRegistrationType: "non_vat",
	lines: [{ taxType: "vat_exempt", vatAmount: "0.00" }],
	vatableSales: "0.00",
	vatAmount: "0.00",
	zeroRatedSales: "0.00",
}

for (const taxTypes of [["vat_exempt"], ["out_of_scope"], ["vat_exempt", "out_of_scope"]]) {
	test(`only confirmed ${taxTypes.join(" + ")} source lines qualify for exemption from both taxes`, () => {
		const input = { ...facts, lines: taxTypes.map(taxType => ({ taxType, vatAmount: "0.00" })) }
		const before = JSON.stringify(input)
		assert.equal(isVatAndPercentageTaxExemptSale(input), true)
		assert.equal(JSON.stringify(input), before)
	})
}

for (const [name, override] of [
	["VAT-registered seller", { sellerVatRegistrationType: "vat" }],
	["unconfigured seller", { sellerVatRegistrationType: "unconfigured" }],
	["missing saved registration", { sellerVatRegistrationType: undefined }],
	["no source lines", { lines: [] }],
	["ordinary Percentage Tax sale", { lines: [{ taxType: "non_vat", vatAmount: "0.00" }] }],
	["zero-rated VAT sale", { lines: [{ taxType: "zero_rated", vatAmount: "0.00" }] }],
	["unconfirmed source classification", { lines: [{ vatAmount: "0.00" }] }],
	[
		"Percentage Tax mixed with exempt",
		{ lines: [...facts.lines, { taxType: "non_vat", vatAmount: "0.00" }] },
	],
	["positive VATable base", { vatableSales: "100.00" }],
	["positive output VAT", { vatAmount: "12.00" }],
	["positive zero-rated base", { zeroRatedSales: "100.00" }],
	["unknown VAT amount", { vatAmount: undefined }],
	["blank VAT amount", { vatAmount: "" }],
	["malformed VAT amount", { vatAmount: "unknown" }],
	["unknown line VAT", { lines: [{ taxType: "vat_exempt" }] }],
	["conflicting line VAT", { lines: [{ taxType: "vat_exempt", vatAmount: "12.00" }] }],
]) {
	test(`${name} cannot qualify merely because displayed VAT might be zero`, () => {
		assert.equal(isVatAndPercentageTaxExemptSale({ ...facts, ...override }), false)
	})
}

const exempt = {
	documentNo: "000001",
	documentLabel: "Sales Invoice",
	companyId: "synthetic-company",
	branchId: "1",
	terminalId: "1",
	sellerVatRegistrationType: "non_vat",
	taxTreatment: "vat_exempt",
	vatAndPercentageTaxExempt: true,
	customerName: "Synthetic Customer",
	transactionDate: "2026-11-28",
	salesType: "credit",
	description: "Confirmed exempt source",
	quantity: 1,
	unitPrice: 100,
	grossAmount: 100,
	discountAmount: 0,
	vatableSales: 0,
	vatExemptSales: 100,
	nonVatSales: 0,
	exemptSales: 100,
	vatZeroRatedSales: 0,
	outputVat: 0,
	netAmount: 100,
	totalAmountDue: 100,
}
const marker = '<div class="qb-receipt-exempt-legend">EXEMPT</div>'

for (const documentLabel of ["Sales Invoice", "Service Invoice"]) {
	test(`${documentLabel} and its printed export show a prominent standalone EXEMPT without changing amounts`, () => {
		const receipt = { ...exempt, documentLabel }
		const before = JSON.stringify(receipt)
		for (const templateType of [
			"vat_invoice",
			"non_vat_invoice",
			"vat_exempt_invoice",
			"vat_zero_rated_invoice",
			"non_vat_mixed_invoice",
		]) {
			for (const render of [buildReceiptDocumentMarkup, buildReceiptExportHtml]) {
				const html = render(receipt, {
					...DEFAULT_RECEIPT_TEMPLATE,
					templateType,
					sellerVatRegistrationType: "vat",
					showVatBreakdown: false,
				})
				assert.ok(html.includes(marker))
				assert.match(html, /NON-VAT REGISTERED TIN/)
				assert.match(html, /TOTAL AMOUNT DUE<\/th><td>100\.00<\/td>/)
			}
		}
		assert.equal(JSON.stringify(receipt), before)
	})
}

for (const kind of ["payment", "refund"]) {
	test(`${kind} receipts keep the originating exempt status on their face`, () => {
		for (const render of [buildReceiptDocumentMarkup, buildReceiptExportHtml]) {
			const html = render(
				{
					...exempt,
					paymentDetails: {
						kind,
						invoiceReference: "000001",
						method: "cash",
						reference: "",
						amountApplied: 25,
						amountTendered: 25,
						change: 0,
						balanceBefore: 100,
						balanceAfter: 75,
					},
					grossAmount: 25,
					netAmount: 25,
					totalAmountDue: 25,
				},
				{ ...DEFAULT_RECEIPT_TEMPLATE, templateType: "payment_receipt" }
			)
			assert.ok(html.includes(marker))
			assert.ok(html.includes(kind === "refund" ? "REFUND RECEIPT" : "PAYMENT RECEIPT"))
			assert.match(html, /NON-VAT REGISTERED TIN/)
		}
	})
}

for (const [name, override] of [
	["missing confirmation", { vatAndPercentageTaxExempt: undefined }],
	["explicit non-exemption", { vatAndPercentageTaxExempt: false }],
	["unfinished draft", { calculationComplete: false }],
	["VAT taxpayer's exempt sale", { sellerVatRegistrationType: "vat" }],
	["unknown seller", { sellerVatRegistrationType: "unconfigured" }],
	["ordinary Percentage Tax treatment", { taxTreatment: "non_vat" }],
	["mixed Percentage Tax amount", { taxTreatment: "mixed", nonVatSales: 50 }],
	["contradictory VATable treatment", { taxTreatment: "vatable" }],
	["contradictory zero-rated treatment", { taxTreatment: "zero_rated" }],
	["recorded VAT", { outputVat: 12 }],
	["recorded VATable sales", { vatableSales: 100 }],
	["recorded zero-rated sales", { vatZeroRatedSales: 100 }],
]) {
	test(`${name} cannot print the whole-document EXEMPT legend even with an old exempt layout`, () => {
		for (const templateType of ["vat_exempt_invoice", "payment_receipt"]) {
			for (const render of [buildReceiptDocumentMarkup, buildReceiptExportHtml]) {
				assert.ok(
					!render(
						{ ...exempt, ...override },
						{ ...DEFAULT_RECEIPT_TEMPLATE, templateType }
					).includes(marker)
				)
			}
		}
	})
}

test("the print document gives the EXEMPT legend a visible border and large bold type", () => {
	const html = buildReceiptExportHtml(exempt, DEFAULT_RECEIPT_TEMPLATE)
	const css = html.match(/\.qb-receipt-exempt-legend \{([^}]+)\}/)?.[1]
	assert.ok(css)
	assert.match(css, /border: 2px solid #000000/)
	assert.match(css, /font-size: 18px/)
	assert.match(css, /font-weight: 800/)
})
