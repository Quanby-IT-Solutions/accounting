import assert from "node:assert/strict"
import test from "node:test"

import { buildReceiptDocumentMarkup, DEFAULT_RECEIPT_TEMPLATE } from "../dist/receipt-template.js"

const receipt = {
	companyId: "rbe-example",
	documentNo: "000023",
	sellerVatRegistrationType: "vat",
	branchId: "1",
	terminalId: "",
	customerName: "Business Buyer",
	transactionDate: "2026-12-20",
	salesType: "credit",
	description: "Registered service",
	quantity: 1,
	unitPrice: 100,
	grossAmount: 100,
	discountAmount: 0,
	vatableSales: 100,
	outputVat: 0,
	netAmount: 100,
	withholdingTax: 2,
	vatOnLocalSales: {
		remittance: "buyer_withholding",
		taxableSales: "100.00",
		vatAmount: "12.00",
		grossTransactionValue: "112.00",
		amountDueToSeller: "98.00",
	},
}

const taxableLine = {
	description: "Registered service",
	quantity: 1,
	unitPrice: 100,
	amount: 100,
	taxType: "vatable",
	vatInclusive: false,
	localSalesVatAmount: "12.00",
}

function lineMarkup(html, description) {
	return html.match(/<tr[^>]*>[\s\S]*?<\/tr>/g).find(row => row.includes(description))
}

test("item-level VAT and the total payable read separately on a buyer-remitted invoice", () => {
	const html = buildReceiptDocumentMarkup(
		{
			...receipt,
			grossAmount: 145,
			netAmount: 145,
			vatExemptSales: 15,
			vatZeroRatedSales: 30,
			vatOnLocalSales: {
				...receipt.vatOnLocalSales,
				grossTransactionValue: "157.00",
				amountDueToSeller: "143.00",
			},
			lineItems: [
				taxableLine,
				{
					...taxableLine,
					description: "Exempt item",
					unitPrice: 15,
					amount: 15,
					taxType: "vat_exempt",
					localSalesVatAmount: undefined,
				},
				{
					...taxableLine,
					description: "Zero item",
					unitPrice: 30,
					amount: 30,
					taxType: "zero_rated",
					localSalesVatAmount: undefined,
				},
			],
		},
		DEFAULT_RECEIPT_TEMPLATE
	)
	assert.match(html, /<th>VAT Treatment and Amount<\/th>/)
	assert.match(html, /<caption>Sales Tax Breakdown<\/caption>/)
	assert.match(html, /<caption>Amount Payable<\/caption>/)
	assert.doesNotMatch(html, /qb-receipt-blank-line/)
	assert.match(
		lineMarkup(html, "Registered service"),
		/VAT on Local Sales<\/span>\s*<strong>12\.00<\/strong>[\s\S]*?>112\.00<\/td>/
	)
	assert.match(lineMarkup(html, "Exempt item"), /VAT Exempt<\/span>\s*<strong>0\.00<\/strong>/)
	assert.match(lineMarkup(html, "Zero item"), /Zero-Rated<\/span>\s*<strong>0\.00<\/strong>/)
	assert.match(html, /Less: VAT to be remitted by buyer<\/th><td>12\.00<\/td>/)
	assert.match(html, /Withholding Tax \(CWT\)<\/th><td>2\.00<\/td>/)
	assert.match(html, /Gross Transaction Value<\/th><td>157\.00<\/td>/)
	assert.match(html, /AMOUNT DUE TO SELLER<\/th><td>143\.00<\/td>/)
})

test("seller remittance adds VAT once to each VAT-inclusive line total", () => {
	for (const [vatInclusive, price, amount] of [
		[false, 100, 100],
		[true, 112, 112],
	]) {
		const html = buildReceiptDocumentMarkup(
			{
				...receipt,
				withholdingTax: 0,
				netAmount: 112,
				outputVat: 12,
				lineItems: [{ ...taxableLine, unitPrice: price, amount, vatInclusive }],
				vatOnLocalSales: {
					...receipt.vatOnLocalSales,
					remittance: "seller_b2c",
					amountDueToSeller: "112.00",
				},
			},
			DEFAULT_RECEIPT_TEMPLATE
		)
		assert.match(lineMarkup(html, "Registered service"), /qb-receipt-right">112\.00<\/td>\s*<\/tr>/)
		assert.match(html, /AMOUNT DUE TO SELLER<\/th><td>112\.00<\/td>/)
		assert.match(html, /Seller remits this VAT/)
		assert.doesNotMatch(html, /Less: VAT to be remitted by buyer/)
		assert.match(html, /Withholding Tax \(CWT\)<\/th><td><\/td>/)
	}
})

test("ordinary invoices retain their five-column line layout and recorded VAT", () => {
	const html = buildReceiptDocumentMarkup(
		{
			...receipt,
			vatOnLocalSales: undefined,
			outputVat: 12,
			lineItems: [{ ...taxableLine, localSalesVatAmount: undefined }],
		},
		DEFAULT_RECEIPT_TEMPLATE
	)
	assert.doesNotMatch(html, /VAT Treatment and Amount|VAT on Local Sales|Amount Payable/)
	assert.match(html, /<th>VAT Amount<\/th><td>12\.00<\/td>/)
	assert.match(html, /qb-receipt-blank-line/)
})
