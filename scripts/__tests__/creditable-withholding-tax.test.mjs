import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import { createRequire } from "node:module"
import { resolve } from "node:path"
import test from "node:test"
import vm from "node:vm"

import { loadContractModule } from "../lib/load-contract-module.mjs"

const root = resolve(import.meta.dirname, "../..")
const ts = createRequire(resolve(root, "package.json"))("typescript")
function load(path) {
	if (path === "packages/contracts/src/receipt-template.ts")
		return loadContractModule("receipt-template.ts")
	const module = { exports: {} }
	vm.runInNewContext(
		ts.transpileModule(readFileSync(resolve(root, path), "utf8"), {
			compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
		}).outputText,
		{ module, exports: module.exports }
	)
	return module.exports
}
const { buildReceiptDocumentMarkup, buildReceiptExportHtml, DEFAULT_RECEIPT_TEMPLATE } = load(
	"packages/contracts/src/receipt-template.ts"
)
const { calculateInvoiceAmounts } = load("packages/contracts/src/invoice-calculation.ts")
const label = "Less: Creditable Withholding Tax (CWT)"
const templateTypes = [
	"vat_invoice",
	"non_vat_invoice",
	"vat_exempt_invoice",
	"vat_zero_rated_invoice",
	"non_vat_mixed_invoice",
]
const receipt = {
	documentNo: "000001",
	documentLabel: "Sales Invoice",
	companyId: "synthetic-company",
	branchId: "1",
	terminalId: "1",
	sellerVatRegistrationType: "vat",
	taxTreatment: "vatable",
	customerName: "Synthetic Customer",
	transactionDate: "2026-11-28",
	salesType: "credit",
	description: "Synthetic CWT sale",
	quantity: 1,
	unitPrice: 1120,
	grossAmount: 1120,
	discountAmount: 0,
	vatableSales: 1000,
	vatExemptSales: 0,
	vatZeroRatedSales: 0,
	outputVat: 120,
	netAmount: 1120,
	withholdingTax: 20,
}

for (const [name, overrides, cwt, due] of [
	["VATable sales", {}, "20.00", "1,100.00"],
	[
		"discounted VATable sales",
		{ discountAmount: 112, vatableSales: 900, outputVat: 108, netAmount: 1008, withholdingTax: 18 },
		"18.00",
		"990.00",
	],
	[
		"VAT-exempt component",
		{ taxTreatment: "vat_exempt", vatableSales: 0, vatExemptSales: 1120, outputVat: 0 },
		"20.00",
		"1,100.00",
	],
	[
		"zero-rated component",
		{ taxTreatment: "zero_rated", vatableSales: 0, vatZeroRatedSales: 1120, outputVat: 0 },
		"20.00",
		"1,100.00",
	],
	[
		"mixed VAT sales",
		{
			taxTreatment: "mixed",
			vatExemptSales: 500,
			vatZeroRatedSales: 200,
			grossAmount: 1820,
			netAmount: 1820,
		},
		"20.00",
		"1,800.00",
	],
	[
		"mixed NON-VAT sales",
		{
			sellerVatRegistrationType: "non_vat",
			taxTreatment: "mixed",
			vatableSales: 0,
			vatExemptSales: 1120,
			outputVat: 0,
			nonVatSales: 1000,
			exemptSales: 120,
		},
		"20.00",
		"1,100.00",
	],
	["no applicable CWT", { withholdingTax: 0 }, "0.00", "1,120.00"],
]) {
	test(`${name} prints a distinct CWT amount before total due across invoice layouts`, () => {
		const invoice = { ...receipt, ...overrides }
		const before = JSON.stringify(invoice)
		for (const templateType of templateTypes) {
			for (const render of [buildReceiptDocumentMarkup, buildReceiptExportHtml]) {
				const html = render(invoice, {
					...DEFAULT_RECEIPT_TEMPLATE,
					templateType,
					showVatBreakdown: false,
				})
				assert.ok(html.includes(`<tr><th>${label}</th><td>${cwt}</td></tr>`))
				assert.equal(html.split(label).length - 1, 1)
				assert.ok(html.indexOf(label) < html.indexOf("TOTAL AMOUNT DUE"))
				assert.ok(html.includes(`TOTAL AMOUNT DUE</th><td>${due}</td>`))
			}
		}
		assert.equal(JSON.stringify(invoice), before)
	})
}

test("CWT does not alter discounted VAT or sales bases and is deducted once", () => {
	const input = {
		lines: [
			{
				quantity: "1",
				unitPrice: "1120.00",
				discountAmount: "112.00",
				taxType: "vatable",
				taxRate: "0.12",
				vatInclusive: true,
			},
		],
	}
	const before = calculateInvoiceAmounts(input)
	const after = calculateInvoiceAmounts({ ...input, withholdingTax: "18.00" })
	assert.equal(after.isComplete, true)
	for (const key of [
		"netAmount",
		"vatableSales",
		"vatAmount",
		"lineDiscount",
		"vatExemptSales",
		"vatZeroRatedSales",
	]) {
		assert.equal(after[key], before[key])
	}
	assert.equal(after.netAmount, "1008.00")
	assert.equal(after.vatableSales, "900.00")
	assert.equal(after.vatAmount, "108.00")
	assert.equal(after.withholdingTax, "18.00")
	assert.equal(after.totalAmountDue, "990.00")
})

test("CWT stays separate from the NON-VAT SSPT and exempt sales buckets", () => {
	const input = {
		sellerIsNonVat: true,
		lines: [
			{
				quantity: "1",
				unitPrice: "1000.00",
				discountAmount: "100.00",
				taxType: "non_vat",
				taxRate: "0",
				vatInclusive: true,
			},
			{
				quantity: "1",
				unitPrice: "120.00",
				taxType: "vat_exempt",
				taxRate: "0",
				vatInclusive: true,
			},
		],
	}
	const before = calculateInvoiceAmounts(input)
	const after = calculateInvoiceAmounts({ ...input, withholdingTax: "18.00" })
	assert.equal(after.isComplete, true)
	assert.equal(after.nonVatSales, before.nonVatSales)
	assert.equal(after.exemptSales, before.exemptSales)
	assert.equal(after.nonVatSales, "900.00")
	assert.equal(after.exemptSales, "120.00")
	assert.equal(after.netAmount, "1020.00")
	assert.equal(after.vatAmount, "0.00")
	assert.equal(after.withholdingTax, "18.00")
	assert.equal(after.totalAmountDue, "1002.00")
})

test("an unfinished calculation labels CWT and total due as Pending", () => {
	const html = buildReceiptDocumentMarkup(
		{ ...receipt, calculationComplete: false, withholdingTax: 0 },
		DEFAULT_RECEIPT_TEMPLATE
	)
	assert.ok(html.includes(`${label}</th><td>Pending</td>`))
	assert.ok(html.includes("TOTAL AMOUNT DUE</th><td>Pending</td>"))
})

test("individual payment and refund receipts do not deduct invoice CWT again", () => {
	for (const kind of ["payment", "refund"]) {
		const html = buildReceiptDocumentMarkup(
			{
				...receipt,
				grossAmount: 300,
				netAmount: 300,
				totalAmountDue: 300,
				paymentDetails: {
					kind,
					invoiceReference: "000001",
					method: "cash",
					reference: "",
					amountApplied: 300,
					amountTendered: 300,
					change: 0,
					balanceBefore: 1100,
					balanceAfter: 800,
				},
			},
			{ ...DEFAULT_RECEIPT_TEMPLATE, templateType: "payment_receipt" }
		)
		assert.ok(!html.includes(label))
		assert.match(html, /(?:TOTAL PAID AMOUNT|AMOUNT REFUNDED)<\/th><td>300\.00<\/td>/)
	}
})
