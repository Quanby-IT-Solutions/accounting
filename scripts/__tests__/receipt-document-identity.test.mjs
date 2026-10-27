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
const types = [
	"vat_invoice",
	"non_vat_invoice",
	"vat_exempt_invoice",
	"vat_zero_rated_invoice",
	"non_vat_mixed_invoice",
	"payment_receipt",
]
const receipt = {
	documentNo: "SI-123",
	companyId: "company-a",
	branchId: "branch-a",
	terminalId: "terminal-a",
	sellerTin: "123-456-789-00000",
	sellerAddress: "Saved business address",
	customerName: "Sample Customer",
	transactionDate: "2026-10-27",
	salesType: "cash",
	description: "Sample sale",
	quantity: 1,
	unitPrice: 112,
	grossAmount: 112,
	discountAmount: 0,
	vatableSales: 100,
	outputVat: 12,
	netAmount: 112,
}

for (const templateType of types) {
	test(`${templateType} retains separate brand and seller names without a subtitle or duplicated branch suffix`, () => {
		const template = {
			...DEFAULT_RECEIPT_TEMPLATE,
			templateType,
			brandName: "Business Brand & Store",
			brandSubtitle: "Hidden Legacy Subtitle",
			sellerRegisteredName: "Registered Taxpayer Name",
		}
		for (const render of [buildReceiptDocumentMarkup, buildReceiptExportHtml]) {
			const html = render(
				{ ...receipt, sellerRegisteredName: "Registered Taxpayer Name", sellerBranchCode: "00000" },
				template
			)
			assert.match(html, /<div class="qb-receipt-brand">Business Brand &amp; Store<\/div>/)
			assert.match(html, /<div class="qb-receipt-strong">Registered Taxpayer Name<\/div>/)
			assert.doesNotMatch(html, /Hidden Legacy Subtitle|<div class="qb-receipt-brand-subtitle">/)
			assert.match(html, /REG(?:ISTERED)? TIN 123-456-789-00000/)
			assert.doesNotMatch(html, / · BRANCH 00000/)
			assert.match(html, /Saved business address/)
		}
	})

	test(`${templateType} cannot reuse a hidden subtitle as a missing seller name`, () => {
		for (const render of [buildReceiptDocumentMarkup, buildReceiptExportHtml]) {
			const html = render(
				{ ...receipt, sellerRegisteredName: "", sellerBranchCode: "00000" },
				{
					...DEFAULT_RECEIPT_TEMPLATE,
					templateType,
					brandName: "Business Brand Name",
					brandSubtitle: "Hidden Subtitle Cannot Become Seller",
					sellerRegisteredName: "",
				}
			)
			assert.doesNotMatch(
				html,
				/Hidden Subtitle Cannot Become Seller|<div class="qb-receipt-brand-subtitle">/
			)
			assert.match(html, /<div class="qb-receipt-brand">Business Brand Name<\/div>/)
			assert.match(html, /<div class="qb-receipt-strong">Business Brand Name<\/div>/)
			assert.match(html, /123-456-789-00000/)
			assert.doesNotMatch(html, / · BRANCH 00000/)
		}
	})
}

for (const templateType of types) {
	test(`${templateType} uses the explicit Non-VAT seller registration in document and export`, () => {
		const settings = {
			...DEFAULT_RECEIPT_TEMPLATE,
			templateType,
			sellerVatRegistrationType: "non_vat",
		}
		for (const render of [buildReceiptDocumentMarkup, buildReceiptExportHtml]) {
			const html = render({ ...receipt, outputVat: 0 }, settings)
			assert.match(html, /NON-VAT REGISTERED TIN 123-456-789-00000/)
			assert.doesNotMatch(html, /(?:^|[>\s])VAT REGISTERED TIN/)
			if (templateType === "payment_receipt") assert.match(html, /PAYMENT RECEIPT/)
			else {
				assert.doesNotMatch(html, /class="qb-receipt-vat-title"/)
				assert.doesNotMatch(html, /VAT INVOICE - (?:ZERO-RATED|VAT EXEMPT) SALE/)
			}
		}
	})

	test(`${templateType} does not claim VAT registration when the company is explicitly unconfigured`, () => {
		for (const render of [buildReceiptDocumentMarkup, buildReceiptExportHtml]) {
			const html = render(
				{ ...receipt, sellerVatRegistrationType: "unconfigured" },
				{ ...DEFAULT_RECEIPT_TEMPLATE, templateType, sellerVatRegistrationType: "vat" }
			)
			assert.match(html, />TIN 123-456-789-00000</)
			assert.doesNotMatch(html, /(?:NON-VAT|VAT) REGISTERED TIN/)
			assert.doesNotMatch(html, /VAT INVOICE|VAT-EXEMPT SALE|ZERO-RATED SALE/)
		}
	})
}

for (const templateType of types.filter(type => type !== "payment_receipt")) {
	for (const documentLabel of ["Sales Invoice", "Service Invoice"]) {
		test(`${templateType} keeps ${documentLabel} and seller registration inside the document without an outside heading`, () => {
			for (const render of [buildReceiptDocumentMarkup, buildReceiptExportHtml]) {
				const html = render(
					{ ...receipt, documentLabel, sellerVatRegistrationType: "non_vat" },
					{ ...DEFAULT_RECEIPT_TEMPLATE, templateType }
				)
				assert.match(
					html,
					/<article class="qb-receipt-document"[^>]*>\s*<section class="qb-receipt-form">/
				)
				assert.doesNotMatch(html, /class="qb-receipt-vat-title"|NON-VAT INVOICE/)
				assert.match(html, /NON-VAT REGISTERED TIN 123-456-789-00000/)
				assert.match(
					html,
					new RegExp(
						`<span class="qb-receipt-title-kind">${documentLabel === "Sales Invoice" ? "SALES" : "SERVICE"}</span><span class="qb-receipt-title-main">INVOICE</span>`
					)
				)
			}
		})
	}
}

for (const templateType of ["vat_invoice", "vat_exempt_invoice", "vat_zero_rated_invoice"]) {
	test(`${templateType} keeps VAT-registered seller identity when this sale has zero VAT`, () => {
		for (const render of [buildReceiptDocumentMarkup, buildReceiptExportHtml]) {
			const html = render(
				{ ...receipt, outputVat: 0, sellerVatRegistrationType: "vat" },
				{ ...DEFAULT_RECEIPT_TEMPLATE, templateType, sellerVatRegistrationType: "non_vat" }
			)
			assert.match(html, /VAT REGISTERED TIN 123-456-789-00000/)
			assert.doesNotMatch(html, /NON-VAT REGISTERED TIN/)
		}
	})
}

test("the issued receipt's registration overrides a stale saved template in both directions", () => {
	for (const [issued, configured, expected] of [
		["non_vat", "vat", "NON-VAT REGISTERED TIN"],
		["vat", "non_vat", "VAT REGISTERED TIN"],
	]) {
		for (const render of [buildReceiptDocumentMarkup, buildReceiptExportHtml]) {
			const html = render(
				{ ...receipt, sellerVatRegistrationType: issued },
				{ ...DEFAULT_RECEIPT_TEMPLATE, sellerVatRegistrationType: configured }
			)
			assert.ok(html.includes(`${expected} 123-456-789-00000`))
			if (issued === "vat") assert.doesNotMatch(html, /NON-VAT REGISTERED TIN/)
		}
	}
})

test("changing the seller's registration presentation never recalculates or mutates posted totals", () => {
	const posted = {
		...receipt,
		sellerVatRegistrationType: "non_vat",
		grossAmount: 222.34,
		discountAmount: 8.76,
		vatableSales: 198.76,
		outputVat: 9.99,
		netAmount: 198.76,
		additionalVat: 12.34,
		withholdingTax: 5.43,
		totalAmountDue: 162.11,
	}
	const settings = { ...DEFAULT_RECEIPT_TEMPLATE, sellerVatRegistrationType: "vat" }
	const beforeReceipt = JSON.stringify(posted)
	const beforeSettings = JSON.stringify(settings)
	for (const render of [buildReceiptDocumentMarkup, buildReceiptExportHtml]) {
		const html = render(posted, settings)
		assert.match(html, /NON-VAT REGISTERED TIN/)
		assert.match(html, /TOTAL AMOUNT DUE<\/th><td>162\.11<\/td>/)
		assert.match(html, /Add: VAT<\/th><td>12\.34<\/td>/)
		assert.equal(JSON.stringify(posted), beforeReceipt)
		assert.equal(JSON.stringify(settings), beforeSettings)
	}
})

test("legacy templates without registration metadata preserve their previous seller labeling", () => {
	for (const templateType of types) {
		const legacySettings = { ...DEFAULT_RECEIPT_TEMPLATE, templateType }
		delete legacySettings.sellerVatRegistrationType
		const html = buildReceiptDocumentMarkup(receipt, legacySettings)
		if (templateType === "payment_receipt") assert.match(html, /REG TIN 123-456-789-00000/)
		else if (["non_vat_invoice", "non_vat_mixed_invoice"].includes(templateType))
			assert.match(html, /NON-VAT REGISTERED TIN 123-456-789-00000/)
		else {
			assert.match(html, /VAT REGISTERED TIN 123-456-789-00000/)
			assert.doesNotMatch(html, /NON-VAT REGISTERED TIN/)
		}
	}
})

test("an unsaved company preview maps its tax registration independently of its template variant", () => {
	const source = readFileSync(resolve(root, "apps/web/core/lib/setup-progress.ts"), "utf8")
	const setupModule = { exports: {} }
	vm.runInNewContext(
		ts.transpileModule(source, {
			compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
		}).outputText,
		{ module: setupModule, exports: setupModule.exports }
	)
	for (const [businessTaxRegime, expected] of [
		["VAT registered", "vat"],
		["Non-VAT", "non_vat"],
		["Unconfigured", "unconfigured"],
		["vat", "vat"],
		["non_vat", "non_vat"],
		["", "unconfigured"],
	]) {
		const draft = { tradeName: "Unsaved Business", businessTaxRegime }
		const before = JSON.stringify(draft)
		assert.equal(
			setupModule.exports.companyDraftTemplateDefaults(draft).sellerVatRegistrationType,
			expected
		)
		assert.equal(JSON.stringify(draft), before)
	}
})
