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
const receipt = {
	documentNo: "SYNTHETIC-MIXED",
	companyId: "synthetic-company",
	branchId: "1",
	terminalId: "1",
	sellerVatRegistrationType: "vat",
	taxTreatment: "mixed",
	customerName: "Synthetic Customer",
	transactionDate: "2026-11-28",
	salesType: "credit",
	description: "Synthetic mixed sale",
	quantity: 1,
	unitPrice: 1820,
	grossAmount: 1820,
	discountAmount: 0,
	vatableSales: 1000,
	vatExemptSales: 500,
	vatZeroRatedSales: 200,
	outputVat: 120,
	netAmount: 1820,
	calculationComplete: true,
	totalAmountDue: 1820,
	lineItems: [
		{
			description: "Synthetic item A",
			quantity: 1,
			unitPrice: 1120,
			amount: 1120,
			taxType: "vatable",
			vatAmount: 120,
		},
		{
			description: "Synthetic item B",
			quantity: 1,
			unitPrice: 500,
			amount: 500,
			taxType: "vat_exempt",
			vatAmount: 0,
		},
		{
			description: "Synthetic item C",
			quantity: 1,
			unitPrice: 200,
			amount: 200,
			taxType: "zero_rated",
			vatAmount: 0,
		},
	],
}
const itemLabel = (description, label) =>
	`${description}<span class="qb-receipt-line-tax-treatment">Tax treatment: ${label}</span>`
const templates = [
	"vat_invoice",
	"non_vat_invoice",
	"vat_exempt_invoice",
	"vat_zero_rated_invoice",
	"non_vat_mixed_invoice",
]

for (const templateType of templates) {
	test(`${templateType} identifies each mixed line from saved tax type across preview and export`, () => {
		const before = JSON.stringify(receipt)
		for (const render of [buildReceiptDocumentMarkup, buildReceiptExportHtml]) {
			const html = render(receipt, {
				...DEFAULT_RECEIPT_TEMPLATE,
				templateType,
				showVatBreakdown: false,
			})
			assert.ok(html.includes(itemLabel("Synthetic item A", "VATable")))
			assert.ok(html.includes(itemLabel("Synthetic item B", "VAT Exempt")))
			assert.ok(html.includes(itemLabel("Synthetic item C", "Zero-Rated")))
			assert.match(html, /VATable Sales<\/th><td>1,000\.00<\/td>/)
			assert.match(html, /VAT Amount<\/th><td>120\.00<\/td>/)
			assert.match(html, /VAT Exempt Sales<\/th><td>500\.00<\/td>/)
			assert.match(html, /Zero-Rated Sales<\/th><td>200\.00<\/td>/)
			assert.match(html, /TOTAL AMOUNT DUE<\/th><td>1,820\.00<\/td>/)
			const header = /<table class="qb-receipt-lines">\s*<thead>([\s\S]*?)<\/thead>/.exec(html)?.[1]
			assert.equal(header?.match(/<th>/g)?.length, 5)
		}
		assert.equal(JSON.stringify(receipt), before)
	})
}

test("recorded classifications identify zero-value mixed lines and retain four explicit zero summary rows", () => {
	const invoice = {
		...receipt,
		taxTreatment: undefined,
		grossAmount: 0,
		vatableSales: 0,
		vatExemptSales: 0,
		vatZeroRatedSales: 0,
		outputVat: 0,
		netAmount: 0,
		totalAmountDue: 0,
		lineItems: receipt.lineItems.map(line => ({ ...line, unitPrice: 0, amount: 0, vatAmount: 0 })),
	}
	for (const templateType of templates) {
		const html = buildReceiptDocumentMarkup(invoice, {
			...DEFAULT_RECEIPT_TEMPLATE,
			templateType,
			showVatBreakdown: false,
		})
		assert.ok(html.includes("Tax treatment: MIXED TAX TREATMENTS"))
		for (const [description, label] of [
			["Synthetic item A", "VATable"],
			["Synthetic item B", "VAT Exempt"],
			["Synthetic item C", "Zero-Rated"],
		])
			assert.ok(html.includes(itemLabel(description, label)))
		for (const label of ["VATable Sales", "VAT Amount", "VAT Exempt Sales", "Zero-Rated Sales"])
			assert.ok(html.includes(`${label}</th><td>0.00</td>`))
	}
})

test("mixed saved VAT line types override a stale VATable header even when the exempt item is zero", () => {
	const invoice = {
		...receipt,
		taxTreatment: "vatable",
		grossAmount: 1120,
		vatExemptSales: 0,
		vatZeroRatedSales: 0,
		netAmount: 1120,
		totalAmountDue: 1120,
		lineItems: [receipt.lineItems[0], { ...receipt.lineItems[1], unitPrice: 0, amount: 0 }],
	}
	for (const render of [buildReceiptDocumentMarkup, buildReceiptExportHtml]) {
		const html = render(invoice, {
			...DEFAULT_RECEIPT_TEMPLATE,
			templateType: "vat_exempt_invoice",
			showVatBreakdown: false,
		})
		assert.ok(html.includes("Tax treatment: MIXED TAX TREATMENTS"))
		assert.ok(html.includes(itemLabel("Synthetic item B", "VAT Exempt")))
		assert.match(html, /VAT Exempt Sales<\/th><td>0\.00<\/td>/)
		assert.match(html, /TOTAL AMOUNT DUE<\/th><td>1,120\.00<\/td>/)
	}
	const nonVat = buildReceiptDocumentMarkup(
		{
			...invoice,
			sellerVatRegistrationType: "non_vat",
			taxTreatment: "non_vat",
			lineItems: [
				{ ...invoice.lineItems[0], taxType: "non_vat" },
				{ ...invoice.lineItems[1], taxType: "out_of_scope" },
			],
		},
		DEFAULT_RECEIPT_TEMPLATE
	)
	assert.ok(!nonVat.includes("Tax treatment: MIXED TAX TREATMENTS"))
})

test("unknown legacy classifications remain unrecorded despite their VAT amounts or selected layout", () => {
	for (const taxType of [undefined, null, "unknown", "mixed", "<script>bad</script>"]) {
		const html = buildReceiptDocumentMarkup(
			{ ...receipt, lineItems: [{ ...receipt.lineItems[0], taxType }] },
			{ ...DEFAULT_RECEIPT_TEMPLATE, templateType: "vat_zero_rated_invoice" }
		)
		assert.ok(
			html.includes(
				'Synthetic item A<span class="qb-receipt-line-tax-treatment">Tax treatment not recorded</span>'
			)
		)
		assert.ok(!html.includes("<script>bad</script>"))
	}
	const html = buildReceiptDocumentMarkup(
		{ ...receipt, lineItems: undefined },
		DEFAULT_RECEIPT_TEMPLATE
	)
	assert.equal(
		html.match(/class="qb-receipt-line-tax-treatment">Tax treatment not recorded/g)?.length,
		1
	)
})

test("a saved line classification is independent of a zero or contradictory VAT amount", () => {
	const html = buildReceiptDocumentMarkup(
		{
			...receipt,
			lineItems: [
				{ ...receipt.lineItems[0], vatAmount: 0 },
				{ ...receipt.lineItems[1], vatAmount: 120 },
			],
		},
		DEFAULT_RECEIPT_TEMPLATE
	)
	assert.ok(html.includes(itemLabel("Synthetic item A", "VATable")))
	assert.ok(html.includes(itemLabel("Synthetic item B", "VAT Exempt")))
})

test("NON-VAT mixed classifications retain their recorded names without guessing a VAT exemption", () => {
	const html = buildReceiptDocumentMarkup(
		{
			...receipt,
			sellerVatRegistrationType: "non_vat",
			lineItems: [
				{ ...receipt.lineItems[0], taxType: "non_vat" },
				{ ...receipt.lineItems[1], taxType: "out_of_scope" },
			],
		},
		DEFAULT_RECEIPT_TEMPLATE
	)
	assert.ok(html.includes(itemLabel("Synthetic item A", "NON-VAT")))
	assert.ok(html.includes(itemLabel("Synthetic item B", "Out of Scope")))
})

test("single-treatment invoices add no label or column even when their layout was changed", () => {
	for (const templateType of templates) {
		const html = buildReceiptDocumentMarkup(
			{
				...receipt,
				taxTreatment: "vatable",
				vatExemptSales: 0,
				vatZeroRatedSales: 0,
				lineItems: [receipt.lineItems[0]],
			},
			{ ...DEFAULT_RECEIPT_TEMPLATE, templateType }
		)
		assert.ok(!html.includes('<span class="qb-receipt-line-tax-treatment">'))
	}
})

test("payment and refund receipt layouts retain their existing supplementary-document presentation", () => {
	for (const kind of ["payment", "refund"]) {
		const html = buildReceiptDocumentMarkup(
			{
				...receipt,
				paymentDetails: {
					kind,
					invoiceReference: "SYNTHETIC-MIXED",
					method: "cash",
					reference: "Synthetic",
					amountApplied: 100,
					amountTendered: 100,
					change: 0,
					balanceBefore: 100,
					balanceAfter: 0,
				},
			},
			{ ...DEFAULT_RECEIPT_TEMPLATE, templateType: "payment_receipt" }
		)
		assert.ok(!html.includes('<span class="qb-receipt-line-tax-treatment">'))
		assert.ok(html.includes("THIS DOCUMENT IS NOT VALID FOR CLAIM OF INPUT TAX"))
	}
})
