import assert from "node:assert/strict"
import test from "node:test"

import { loadContractModule } from "../lib/load-contract-module.mjs"

const { buildReceiptDocumentMarkup, DEFAULT_RECEIPT_TEMPLATE } =
	loadContractModule("receipt-template.ts")
const receipt = {
	documentNo: "000042",
	companyId: "seller",
	branchId: "1",
	terminalId: "1",
	customerName: "Buyer",
	transactionDate: "2026-12-04",
	salesType: "cash",
	description: "",
	quantity: 1,
	unitPrice: 0,
	grossAmount: 0,
	discountAmount: 0,
	vatableSales: 0,
	outputVat: 0,
	netAmount: 0,
	totalAmountDue: 0,
	sellerVatRegistrationType: "vat",
	calculationComplete: true,
	lineItems: [],
}
const linesTable = html => html.match(/<table class="qb-receipt-lines">([\s\S]*?)<\/table>/)[1]

for (const count of [0, 1, 3, 7]) {
	test(`${count} entered items retain a four-row ruled grid without invented amounts`, () => {
		const facts = {
			...receipt,
			lineItems: Array.from({ length: count }, (_, index) => ({
				description: `Recorded item ${index + 1}`,
				unit: "unit",
				quantity: 1,
				unitPrice: 850,
				amount: 850,
			})),
		}
		const before = structuredClone(facts)
		const table = linesTable(buildReceiptDocumentMarkup(facts, DEFAULT_RECEIPT_TEMPLATE))
		const body = table.match(/<tbody>([\s\S]*?)<\/tbody>/)[1]
		assert.equal((body.match(/<tr\b/g) || []).length, Math.max(4, count))
		assert.doesNotMatch(body, /colspan="5"/)
		assert.equal((body.match(/850\.00/g) || []).length, count * 2)
		assert.equal(
			(body.match(/aria-hidden="true"/g) || []).length,
			Math.max(4 - Math.max(count, 1), 0)
		)
		assert.deepEqual(facts, before)
	})
}

test("ordinary Non-VAT sales and zero discount remain visible without invented VAT", () => {
	const facts = {
		...receipt,
		sellerVatRegistrationType: "non_vat",
		taxTreatment: "non_vat",
		nonVatSales: 3000,
		exemptSales: 0,
		vatExemptSales: 3000,
		grossAmount: 3000,
		netAmount: 3000,
		totalAmountDue: 2940,
		withholdingTax: 60,
	}
	const before = structuredClone(facts)
	const html = buildReceiptDocumentMarkup(facts, {
		...DEFAULT_RECEIPT_TEMPLATE,
		templateType: "non_vat_invoice",
	})
	assert.match(html, /Percentage Tax \(SSPT\)<\/th><td>3,000\.00<\/td>/)
	assert.match(html, /Exempt Sales<\/th><td>0\.00<\/td>/)
	assert.match(html, /Less: Discount/)
	assert.match(html, /TOTAL AMOUNT DUE<\/th><td>2,940\.00<\/td>/)
	assert.doesNotMatch(html, /VATable Sales|Add: VAT|Less: VAT/)
	assert.deepEqual(facts, before)
})

for (const [templateType, amountKey, label] of [
	["vat_exempt_invoice", "vatExemptSales", "VAT Exempt Sales"],
	["vat_zero_rated_invoice", "vatZeroRatedSales", "Zero-Rated Sales"],
]) {
	test(`${templateType} retains its recorded sales basis`, () => {
		const html = buildReceiptDocumentMarkup(
			{ ...receipt, [amountKey]: 850, grossAmount: 850, netAmount: 850, totalAmountDue: 850 },
			{ ...DEFAULT_RECEIPT_TEMPLATE, templateType }
		)
		assert.ok(html.includes(`${label}</th><td>850.00</td>`))
	})
}

test("registered seller identity prints without internal branch labels or Sold To terms", () => {
	const html = buildReceiptDocumentMarkup(
		{
			...receipt,
			branchName: "East <Branch>",
			sellerBranchCode: "00001",
			branchAddress: "Recorded address",
			sellerRegisteredName: "Registered <Seller>",
			sellerAddress: "Registered branch address",
			sellerTin: "123-456-789-00001",
			terms: "Net 30",
			businessStyle: "Buyer <Trade>",
			customerAccountNo: "AC-0042",
		},
		DEFAULT_RECEIPT_TEMPLATE
	)
	const header = html.match(/<header class="qb-receipt-header">([\s\S]*?)<\/header>/)[1]
	const soldTo = html.match(/<section class="qb-receipt-sold-to">([\s\S]*?)<\/section>/)[1]
	assert.match(header, /Registered &lt;Seller&gt;/)
	assert.match(header, /Registered branch address/)
	assert.match(header, /123-456-789-00001/)
	assert.doesNotMatch(header, /East &lt;Branch&gt;|TIN branch code|Branch 001/i)
	assert.match(html, /Business Style/)
	assert.match(html, /Buyer &lt;Trade&gt;/)
	assert.match(html, /Account No\./)
	assert.match(html, /AC-0042/)
	assert.doesNotMatch(soldTo, /Terms|Net 30/)
})
