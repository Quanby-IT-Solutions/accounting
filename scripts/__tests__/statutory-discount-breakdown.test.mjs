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
	buildReceiptDocumentMarkup,
	buildReceiptExportHtml,
	DEFAULT_RECEIPT_TEMPLATE,
	formatInvoiceDiscountRate,
} = module.exports
const templates = [
	"vat_invoice",
	"non_vat_invoice",
	"vat_exempt_invoice",
	"vat_zero_rated_invoice",
	"non_vat_mixed_invoice",
]
const receipt = {
	documentNo: "000001",
	companyId: "synthetic-company",
	branchId: "1",
	terminalId: "1",
	sellerVatRegistrationType: "vat",
	taxTreatment: "vat_exempt",
	beneficiaryIdType: "pwd",
	beneficiaryIdNo: "SYNTHETIC-PWD-ID",
	customerName: "Synthetic Customer",
	transactionDate: "2026-11-28",
	salesType: "credit",
	description: "Synthetic sale",
	quantity: 1,
	unitPrice: 1120,
	grossAmount: 1120,
	discountAmount: 320,
	vatableSales: 0,
	vatExemptSales: 800,
	vatZeroRatedSales: 0,
	outputVat: 0,
	netAmount: 800,
	scPwdDiscount: 200,
	withholdingTax: 20,
	totalAmountDue: 780,
	calculationComplete: true,
	totalSalesVatInclusive: 1120,
	lessVat: 120,
	amountNetOfVat: 1000,
	discountBase: 200,
	statutoryDiscountAmount: 200,
}
const row = {
	lineNo: 1,
	description: "Eligible item",
	discountRate: "0.2000",
	discountBase: "1000.00",
	discountAmount: "200.00",
	vatExemptionRate: "0.1200",
	vatExemptionAmount: "120.00",
}

for (const templateType of templates) {
	test(`${templateType} shows the 20% discount and recorded 12% exemption separately`, () => {
		const invoice = { ...receipt, statutoryDiscountBreakdown: [row] }
		const before = JSON.stringify(invoice)
		for (const render of [buildReceiptDocumentMarkup, buildReceiptExportHtml]) {
			const html = render(invoice, {
				...DEFAULT_RECEIPT_TEMPLATE,
				templateType,
				showVatBreakdown: false,
			})
			assert.match(html, /Discount base \(net of VAT\)<\/th><td>1,000\.00<\/td>/)
			assert.match(html, /Discount \(20%\)<\/th><td>200\.00<\/td>/)
			assert.match(html, /VAT exemption \(12%\)<\/th><td>120\.00<\/td>/)
			assert.match(html, /Creditable Withholding Tax \(CWT\)<\/th><td>20\.00<\/td>/)
			assert.match(html, /TOTAL AMOUNT DUE<\/th><td>780\.00<\/td>/)
			assert.ok(html.includes("SYNTHETIC-PWD-ID"))
			assert.ok(!html.includes('class="qb-receipt-exempt-legend"'))
		}
		assert.equal(JSON.stringify(invoice), before)
	})
}

for (const [rate, amount, label] of [
	[0.05, 50, "5%"],
	[0.1, 100, "10%"],
	[0.2, 200, "20%"],
]) {
	test(`a separately recorded ${label} discount displays its rate and amount`, () => {
		const html = buildReceiptDocumentMarkup(
			{
				...receipt,
				scPwdDiscount: 0,
				statutoryDiscountAmount: 0,
				discountDetails: [
					{
						discountType: "solo_parent",
						rate,
						amount,
						vatImpactAmount: 0,
						beneficiaryIdNo: "SYNTHETIC-ID",
					},
				],
			},
			DEFAULT_RECEIPT_TEMPLATE
		)
		assert.ok(html.includes(`Discount (${label}): ${amount.toFixed(2)}`))
		assert.ok(html.includes("VAT adjustment: 0.00"))
		assert.ok(!html.includes("VAT exemption (12%)"))
	})
}

test("a capped discount VAT adjustment is not labeled a 12% exemption", () => {
	const html = buildReceiptDocumentMarkup(
		{
			...receipt,
			scPwdDiscount: 0,
			statutoryDiscountAmount: 0,
			discountDetails: [
				{ discountType: "senior_citizen", rate: 0.2, amount: 200, vatImpactAmount: 12 },
			],
		},
		DEFAULT_RECEIPT_TEMPLATE
	)
	assert.ok(html.includes("Discount (20%): 200.00"))
	assert.ok(html.includes("VAT adjustment: 12.00"))
	assert.ok(!html.includes("VAT exemption (12%)"))
})

test("an additional approved discount does not relabel combined adjustments as a 20% discount", () => {
	const html = buildReceiptDocumentMarkup(
		{
			...receipt,
			discountAmount: 370,
			netAmount: 750,
			totalAmountDue: 730,
			calculationComplete: undefined,
			lessVat: undefined,
			amountNetOfVat: undefined,
			discountBase: undefined,
			statutoryDiscountAmount: undefined,
			statutoryDiscountBreakdown: [row],
			discountDetails: [{ discountType: "manual", rate: 0.05, amount: 50, vatImpactAmount: 0 }],
		},
		DEFAULT_RECEIPT_TEMPLATE
	)
	assert.match(html, /Discount \(20%\)<\/th><td>200\.00<\/td>/)
	assert.ok(html.includes("Discount (5%): 50.00"))
	assert.match(html, /Less: Recorded Discounts \/ Adjustments<\/th><td>370\.00<\/td>/)
	assert.ok(!html.includes("[SC/PWD · 20%]"))
	assert.match(html, /TOTAL AMOUNT DUE<\/th><td>730\.00<\/td>/)
})

test("a legacy exemption amount does not establish its original VAT percentage", () => {
	const html = buildReceiptDocumentMarkup(receipt, DEFAULT_RECEIPT_TEMPLATE)
	assert.match(html, /Discount \(rate not recorded\)<\/th><td>200\.00<\/td>/)
	assert.match(html, /VAT exemption \(rate not recorded\)<\/th><td>120\.00<\/td>/)
	assert.ok(!html.includes("VAT exemption (12%)"))
})

test("missing legacy facts are not shown as a confirmed zero VAT exemption", () => {
	const html = buildReceiptDocumentMarkup(
		{
			...receipt,
			calculationComplete: undefined,
			statutoryDiscountAmount: undefined,
			lessVat: undefined,
		},
		DEFAULT_RECEIPT_TEMPLATE
	)
	assert.match(html, /VAT exemption \(rate not recorded\)<\/th><td>Not recorded<\/td>/)
	assert.ok(html.includes("Less: Recorded Discounts / Adjustments"))
	assert.ok(!html.includes("VAT exemption (12%)"))
})

test("NON-VAT benefit sales retain a known 20% discount with no VAT exemption applied", () => {
	const html = buildReceiptDocumentMarkup(
		{
			...receipt,
			sellerVatRegistrationType: "non_vat",
			grossAmount: 1000,
			discountAmount: 200,
			totalSalesVatInclusive: 1000,
			lessVat: 0,
			statutoryDiscountBreakdown: [{ ...row, vatExemptionRate: "0", vatExemptionAmount: "0.00" }],
		},
		DEFAULT_RECEIPT_TEMPLATE
	)
	assert.match(html, /Discount \(20%\)<\/th><td>200\.00<\/td>/)
	assert.match(html, /VAT exemption \(not applicable\)<\/th><td>0\.00<\/td>/)
	assert.ok(!html.includes("VAT exemption (12%)"))
})

test("unknown recorded VAT rate remains unknown even beside a positive exemption amount", () => {
	const html = buildReceiptDocumentMarkup(
		{ ...receipt, statutoryDiscountBreakdown: [{ ...row, vatExemptionRate: null }] },
		DEFAULT_RECEIPT_TEMPLATE
	)
	assert.match(html, /VAT exemption \(Rate not recorded\)<\/th><td>120\.00<\/td>/)
	assert.ok(!html.includes("VAT exemption (12%)"))
})

test("unfinished amounts stay Pending while known rates remain visible", () => {
	const html = buildReceiptDocumentMarkup(
		{ ...receipt, calculationComplete: false, statutoryDiscountBreakdown: [row] },
		DEFAULT_RECEIPT_TEMPLATE
	)
	assert.match(html, /Discount \(20%\)<\/th><td>Pending<\/td>/)
	assert.match(html, /VAT exemption \(12%\)<\/th><td>Pending<\/td>/)
})

test("missing or malformed rates are never fabricated as 0%, 5%, 10%, or 20%", () => {
	for (const rate of [null, undefined, "", "bad", "0", Infinity, "20"])
		assert.equal(formatInvoiceDiscountRate(rate), "Rate not recorded")
	assert.equal(formatInvoiceDiscountRate("0.0500"), "5%")
	assert.equal(formatInvoiceDiscountRate("0.1000"), "10%")
	assert.equal(formatInvoiceDiscountRate("0.2000"), "20%")
	assert.equal(formatInvoiceDiscountRate("-0.2000"), "-20%")
})
