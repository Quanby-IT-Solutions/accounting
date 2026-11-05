import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import { createRequire } from "node:module"
import { resolve } from "node:path"
import test from "node:test"
import vm from "node:vm"

const root = resolve(import.meta.dirname, "../..")
const ts = createRequire(resolve(root, "package.json"))("typescript")
function evaluate(source, globals = {}) {
	const module = { exports: {} }
	vm.runInNewContext(
		ts.transpileModule(source, {
			compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
		}).outputText,
		{ module, exports: module.exports, ...globals }
	)
	return module.exports
}
const receipt = evaluate(
	readFileSync(resolve(root, "packages/contracts/src/receipt-template.ts"), "utf8")
)
const pagePath = resolve(
	root,
	"apps/web/app/(site)/(workspace)/accounting/receipt-template/page.tsx"
)
const page = ts.createSourceFile(
	pagePath,
	readFileSync(pagePath, "utf8"),
	ts.ScriptTarget.Latest,
	true,
	ts.ScriptKind.TSX
)
// Test the real page's sample builder without mounting unrelated hooks or fetching company records.
const selected = page.statements
	.filter(
		node =>
			(ts.isFunctionDeclaration(node) && node.name?.text === "sampleReceiptForTitle") ||
			(ts.isVariableStatement(node) &&
				node.declarationList.declarations.some(item => item.name.getText(page) === "sampleReceipt"))
	)
	.map(node => node.getText(page))
	.join("\n")
const { sampleReceiptForTitle } = evaluate(
	`${selected}\nexports.sampleReceiptForTitle = sampleReceiptForTitle`,
	{
		formatInvoiceNumber: receipt.formatInvoiceNumber,
	}
)

test("NON-VAT registration suppresses sample VAT even when the saved layout is VAT Invoice", () => {
	const template = { ...receipt.DEFAULT_RECEIPT_TEMPLATE, sellerVatRegistrationType: "non_vat" }
	const sample = sampleReceiptForTitle("Sales Invoice", "company-a", "vat_invoice", template, null)
	assert.equal(sample.outputVat, 0)
	assert.equal(sample.vatableSales, 0)
	assert.equal(sample.netAmount, 1600)
	const markup = receipt.buildReceiptDocumentMarkup(sample, template)
	assert.doesNotMatch(markup, /Add: VAT|171\.43|1,428\.57/)
	assert.match(markup, /TOTAL AMOUNT DUE<\/th><td>1,600\.00/)
})

test("VAT-registered previews retain VAT and NON-VAT layouts suppress it", () => {
	const template = { ...receipt.DEFAULT_RECEIPT_TEMPLATE, sellerVatRegistrationType: "vat" }
	const taxable = sampleReceiptForTitle("Sales Invoice", "company-a", "vat_invoice", template, null)
	assert.equal(taxable.outputVat, 171.43)
	assert.equal(taxable.vatableSales, 1428.57)
	for (const type of ["non_vat_invoice", "non_vat_mixed_invoice"])
		assert.equal(
			sampleReceiptForTitle("Sales Invoice", "company-a", type, template, null).outputVat,
			0
		)
})
