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
