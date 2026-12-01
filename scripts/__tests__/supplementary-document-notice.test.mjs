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
const { buildReceiptDocumentMarkup, buildReceiptExportHtml, DEFAULT_RECEIPT_TEMPLATE } =
	module.exports
const phrase = "THIS DOCUMENT IS NOT VALID FOR CLAIM OF INPUT TAX"
const notice = `<div class="qb-receipt-input-tax-notice"><strong>${phrase}</strong></div>`
const receipt = {
	documentNo: "PAY-2026-000001",
	documentLabel: "Sales Invoice",
	companyId: "synthetic-company",
	branchId: "1",
	terminalId: "1",
	customerName: "Synthetic Customer",
	transactionDate: "2026-11-28",
	salesType: "cash",
	description: "Payment for 000001",
	quantity: 1,
	unitPrice: 112,
	grossAmount: 112,
	discountAmount: 0,
	vatableSales: 0,
	vatExemptSales: 0,
	vatZeroRatedSales: 0,
	outputVat: 0,
	netAmount: 112,
	totalAmountDue: 112,
}

for (const kind of ["payment", "refund"]) {
	for (const sellerVatRegistrationType of ["vat", "non_vat", "unconfigured", undefined]) {
		test(`${kind} receipt for ${sellerVatRegistrationType ?? "legacy"} seller always prints the exact bold notice on its face`, () => {
			const source = {
				...receipt,
				sellerVatRegistrationType,
				paymentDetails: {
					kind,
					invoiceReference: "000001",
					method: "cash",
					reference: "",
					amountApplied: 112,
					amountTendered: 112,
					change: 0,
					balanceBefore: 112,
					balanceAfter: 0,
				},
			}
			const before = JSON.stringify(source)
			for (const footerHtml of ["", "Custom business footer"]) {
				for (const render of [buildReceiptDocumentMarkup, buildReceiptExportHtml]) {
					const html = render(source, {
						...DEFAULT_RECEIPT_TEMPLATE,
						templateType: "payment_receipt",
						footerHtml,
						showVatBreakdown: false,
						showDraftBadge: false,
					})
					assert.ok(html.includes(notice))
					assert.ok(html.indexOf(notice) < html.indexOf('<section class="qb-receipt-form'))
					assert.ok(
						html.includes(
							`<div class="qb-payment-heading-title">${kind === "refund" ? "REFUND RECEIPT" : "OFFICIAL RECEIPT"}</div>`
						)
					)
					assert.doesNotMatch(html, /<div class="qb-payment-heading-title">.*INVOICE/)
					assert.match(html, /<td>112\.00<\/td>/)
				}
			}
			assert.equal(JSON.stringify(source), before)
		})
	}
}

test("the supplementary notice remains independent of the whole-document EXEMPT legend", () => {
	const html = buildReceiptDocumentMarkup(
		{
			...receipt,
			sellerVatRegistrationType: "non_vat",
			taxTreatment: "vat_exempt",
			vatAndPercentageTaxExempt: true,
			exemptSales: 112,
			nonVatSales: 0,
		},
		{ ...DEFAULT_RECEIPT_TEMPLATE, templateType: "payment_receipt", footerHtml: "" }
	)
	assert.ok(html.includes(notice))
	assert.ok(html.includes('<div class="qb-receipt-exempt-legend">EXEMPT</div>'))
})

test("the exported notice has conspicuous fixed black and bold typography", () => {
	const html = buildReceiptExportHtml(receipt, {
		...DEFAULT_RECEIPT_TEMPLATE,
		templateType: "payment_receipt",
	})
	const css = html.match(/\.qb-receipt-input-tax-notice \{([^}]+)\}/)?.[1]
	assert.ok(css)
	assert.match(css, /color: #000000/)
	assert.match(css, /font-size: 12px/)
	assert.match(css, /font-weight: 800/)
	assert.ok(html.includes(notice))
})

for (const documentLabel of ["Sales Invoice", "Service Invoice"]) {
	test(`a primary VAT ${documentLabel} is not converted into a supplementary document`, () => {
		for (const render of [buildReceiptDocumentMarkup, buildReceiptExportHtml]) {
			const html = render(
				{
					...receipt,
					documentLabel,
					sellerVatRegistrationType: "vat",
					taxTreatment: "vatable",
					vatableSales: 100,
					outputVat: 12,
				},
				DEFAULT_RECEIPT_TEMPLATE
			)
			assert.ok(!html.includes(notice))
			assert.ok(!html.includes(phrase))
			assert.match(html, /class="qb-receipt-title-main">INVOICE/)
		}
	})
}

for (const title of ["Official Receipt", "Acknowledgement Receipt", "Collection Receipt"]) {
	test(`${title} replaces PAYMENT RECEIPT in the same heading and keeps the input-tax notice`, () => {
		for (const render of [buildReceiptDocumentMarkup, buildReceiptExportHtml]) {
			const html = render(
				{ ...receipt, documentLabel: title },
				{
					...DEFAULT_RECEIPT_TEMPLATE,
					templateType: "payment_receipt",
					documentTitle: title,
					footerHtml: "Saved receipt footer",
				}
			)
			assert.ok(html.includes(`<div class="qb-payment-heading-title">${title.toUpperCase()}</div>`))
			assert.ok(!html.includes("PAYMENT RECEIPT"))
			assert.ok(html.includes(notice))
			assert.match(html, /Saved receipt footer/)
		}
		const exported = buildReceiptExportHtml(
			{ ...receipt, documentLabel: title },
			{
				...DEFAULT_RECEIPT_TEMPLATE,
				templateType: "payment_receipt",
				documentTitle: title,
			}
		)
		assert.match(exported, /\.qb-payment-heading-title \{[^}]*font-size: 17px/)
	})
}

test("a stored Payment Receipt title prints as Official Receipt without dropping the notice", () => {
	const html = buildReceiptDocumentMarkup(
		{ ...receipt, documentLabel: "Payment Receipt" },
		{
			...DEFAULT_RECEIPT_TEMPLATE,
			templateType: "payment_receipt",
			documentTitle: "Payment Receipt",
		}
	)
	assert.ok(html.includes('<div class="qb-payment-heading-title">OFFICIAL RECEIPT</div>'))
	assert.ok(html.includes(notice))
})

test("invoice headers omit separate branch lines and internal notes", () => {
	const html = buildReceiptDocumentMarkup(
		{
			...receipt,
			documentLabel: "Sales Invoice",
			branchName: "Head Office",
			sellerBranchCode: "QA-HO",
			sellerTin: "123-456-789",
		},
		{
			...DEFAULT_RECEIPT_TEMPLATE,
			templateType: "vat_invoice",
			footerHtml: "<p>INTERNAL QA TEST — synthetic transactions only.</p>",
		}
	)
	assert.ok(!html.includes("INTERNAL QA TEST"))
	assert.ok(!html.includes("<p>INTERNAL QA TEST"))
	assert.ok(!html.includes("synthetic transactions only"))
	assert.ok(!html.includes("&lt;p&gt;"))
	assert.ok(!html.includes("Branch 000"))
	assert.ok(!html.includes("Head Office"))
	assert.ok(!html.includes("TIN branch code:"))
	assert.ok(html.includes("123-456-789-00000"))
})

test("a group bill prints the form VAT lines and the statutory rate", () => {
	const html = buildReceiptDocumentMarkup(
		{
			...receipt,
			documentLabel: "Sales Invoice",
			sellerVatRegistrationType: "vat",
			taxTreatment: "mixed",
			grossAmount: 3400,
			totalSalesVatInclusive: 3400,
			netAmount: 3157.14,
			totalAmountDue: 3157.14,
			outputVat: 273.21,
			vatableSales: 2276.79,
			vatExemptSales: 758.93,
			scPwdDiscount: 151.79,
			statutoryDiscountAmount: 151.79,
			groupDiscountAllocation: {
				headCount: 4,
				vatRate: "0.12",
				remarks:
					"Group bill: 4 persons, 1 SC; discount allocated by number of persons (RMC 38-2012)",
				totalDiscount: "151.79",
				totalVatExemption: "91.07",
				totalDue: "607.14",
				allocations: [
					{
						name: "Test Senior",
						idNo: "TEST-SC-005",
						classification: "senior_citizen",
						shareInclusive: "850.00",
						vatExemptAmount: "758.93",
						vatExemption: "91.07",
						discount: "151.79",
						amountDue: "607.14",
						net: "607.14",
						rate: "0.20",
						signature: "Test Senior",
					},
				],
			},
		},
		DEFAULT_RECEIPT_TEMPLATE
	)
	assert.match(html, /Less: VAT<\/th><td>364\.29<\/td>/)
	assert.match(html, /Amount : Net of VAT<\/th><td>3,035\.71<\/td>/)
	assert.match(html, /Less: Discount \(20%\)/)
	assert.ok(html.includes("VAT exemption: 91.07"))
	assert.ok(html.includes("TEST-SC-005"))
	assert.ok(!html.includes("Discount (rate not recorded)"))
	assert.ok(!html.includes("516.07"))
})

test("a NON-VAT primary invoice retains its existing input-tax restriction", () => {
	const html = buildReceiptDocumentMarkup(
		{ ...receipt, sellerVatRegistrationType: "non_vat", taxTreatment: "non_vat" },
		{ ...DEFAULT_RECEIPT_TEMPLATE, templateType: "non_vat_invoice" }
	)
	assert.ok(html.includes(notice))
	assert.ok(html.indexOf('<section class="qb-receipt-form">') < html.indexOf(notice))
})
