import assert from "node:assert/strict"
import test from "node:test"

import { loadContractModule } from "../lib/load-contract-module.mjs"

const { buildReceiptDocumentMarkup, buildReceiptExportHtml, DEFAULT_RECEIPT_TEMPLATE } =
	loadContractModule("receipt-template.ts")
const receipt = {
	documentNo: "B2-000042",
	documentLabel: "Service Invoice",
	companyId: "synthetic-company",
	branchId: "1",
	terminalId: "1",
	sellerVatRegistrationType: "non_vat",
	taxTreatment: "non_vat",
	customerName: "Synthetic Customer",
	transactionDate: "2026-12-04",
	salesType: "credit",
	description: "Synthetic service",
	quantity: 1,
	unitPrice: 3000,
	grossAmount: 3000,
	discountAmount: 0,
	vatableSales: 0,
	vatExemptSales: 3000,
	vatZeroRatedSales: 0,
	outputVat: 0,
	netAmount: 3000,
	totalAmountDue: 2940,
	withholdingTax: 60,
	nonVatSales: 3000,
	exemptSales: 0,
	calculationComplete: true,
}
const template = { ...DEFAULT_RECEIPT_TEMPLATE, templateType: "non_vat_invoice" }
for (const [name, fields] of [
	[
		"empty",
		{
			nonVatSales: 0,
			exemptSales: 0,
			grossAmount: 0,
			netAmount: 0,
			totalAmountDue: 0,
			withholdingTax: 0,
		},
	],
	["ordinary SSPT category", { nonVatSales: 3000, exemptSales: 0 }],
	["ordinary exempt category", { nonVatSales: 0, exemptSales: 3000 }],
	["stale confirmed mixed flag", { taxTreatment: "mixed", nonVatSales: 3000, exemptSales: 0 }],
]) {
	test(`${name} retains both recorded Non-VAT sales categories`, () => {
		const facts = { ...receipt, ...fields },
			before = structuredClone(facts)
		for (const render of [buildReceiptDocumentMarkup, buildReceiptExportHtml]) {
			const html = render(facts, template)
			assert.match(html, /Percentage Tax \(SSPT\)<\/th>/)
			assert.match(html, /Exempt Sales<\/th>/)
			assert.match(html, /THIS DOCUMENT IS NOT VALID FOR CLAIM OF INPUT TAX/)
			assert.match(html, /Received the amount of/)
			assert.ok(
				html.includes(
					`TOTAL AMOUNT DUE</th><td>${facts.totalAmountDue.toLocaleString("en-US", { minimumFractionDigits: 2 })}</td>`
				)
			)
			assert.ok(
				html.includes(`Withholding Tax (CWT)</th><td>${facts.withholdingTax.toFixed(2)}</td>`)
			)
		}
		assert.deepEqual(facts, before)
	})
}

test("an empty ordinary draft retains pending sales categories while calculating", () => {
	const html = buildReceiptDocumentMarkup(
		{ ...receipt, nonVatSales: 0, exemptSales: 0, calculationComplete: false, isDraft: true },
		template
	)
	assert.match(html, /Percentage Tax \(SSPT\)<\/th><td>Pending<\/td>/)
	assert.match(html, /Exempt Sales<\/th><td>Pending<\/td>/)
	assert.match(html, /Received the amount of/)
	assert.match(html, /TOTAL AMOUNT DUE<\/th><td>Pending<\/td>/)
})

for (const [name, fields, layout] of [
	["explicit mixed layout", { nonVatSales: 3000, exemptSales: 0 }, "non_vat_mixed_invoice"],
	[
		"actual two-category sale with stale ordinary layout",
		{ nonVatSales: 2500, exemptSales: 500 },
		"non_vat_invoice",
	],
	[
		"actual mixed line types with stale ordinary layout",
		{
			nonVatSales: 0,
			exemptSales: 0,
			lineItems: [
				{
					description: "ordinary item",
					quantity: 1,
					unitPrice: 2500,
					amount: 2500,
					taxType: "non_vat",
				},
				{
					description: "exempt item",
					quantity: 1,
					unitPrice: 500,
					amount: 500,
					taxType: "vat_exempt",
				},
			],
		},
		"non_vat_invoice",
	],
]) {
	test(`${name} retains both B5 category rows`, () => {
		const facts = { ...receipt, ...fields },
			before = structuredClone(facts)
		const html = buildReceiptDocumentMarkup(facts, { ...template, templateType: layout })
		assert.match(html, /Percentage Tax \(SSPT\)<\/th>/)
		assert.match(html, /Exempt Sales<\/th>/)
		assert.deepEqual(facts, before)
	})
}

test("a pending explicitly mixed sale retains both pending categories", () => {
	const html = buildReceiptDocumentMarkup(
		{
			...receipt,
			taxTreatment: "mixed",
			nonVatSales: 0,
			exemptSales: 0,
			calculationComplete: false,
		},
		template
	)
	assert.match(html, /Percentage Tax \(SSPT\)<\/th><td>Pending<\/td>/)
	assert.match(html, /Exempt Sales<\/th><td>Pending<\/td>/)
})

for (const [name, fields] of [
	["both split fields are missing", { nonVatSales: undefined, exemptSales: undefined }],
	["one split field is missing", { nonVatSales: undefined }],
	["split fields are null", { nonVatSales: null, exemptSales: null }],
	["a split field is not finite", { nonVatSales: NaN, exemptSales: 0 }],
	["a split field is negative", { nonVatSales: -1, exemptSales: 0 }],
]) {
	test(`unclassified legacy amount is retained when ${name}`, () => {
		const facts = { ...receipt, ...fields },
			before = structuredClone(facts)
		const html = buildReceiptDocumentMarkup(facts, template)
		assert.match(html, /Non-VAT Sales<\/th><td>3,000\.00<\/td>/)
		assert.doesNotMatch(html, /Percentage Tax \(SSPT\)|Exempt Sales<\/th>/)
		assert.match(html, /TOTAL AMOUNT DUE<\/th><td>2,940\.00<\/td>/)
		assert.deepEqual(facts, before)
	})
}

test("a stale Non-VAT layout does not hide recorded VAT registration and amounts", () => {
	const facts = {
			...receipt,
			sellerVatRegistrationType: "vat",
			vatableSales: 2678.57,
			outputVat: 321.43,
		},
		before = structuredClone(facts)
	const html = buildReceiptDocumentMarkup(facts, template)
	assert.match(html, /VATable Sales<\/th><td>2,678\.57<\/td>/)
	assert.match(html, /VAT Amount<\/th><td>321\.43<\/td>/)
	assert.deepEqual(facts, before)
})
