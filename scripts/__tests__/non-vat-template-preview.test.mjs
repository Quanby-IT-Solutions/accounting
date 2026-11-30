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

test("template choices use the separate VAT invoice labels without relabeling NON-VAT layouts", () => {
	const path = resolve(
		root,
		"apps/web/features/sales-invoice-official-receipt/components/receipt-template-editor.tsx"
	)
	const source = ts.createSourceFile(
		path,
		readFileSync(path, "utf8"),
		ts.ScriptTarget.Latest,
		true,
		ts.ScriptKind.TSX
	)
	const options = source.statements.find(
		node =>
			ts.isVariableStatement(node) &&
			node.declarationList.declarations.some(
				item => item.name.getText(source) === "receiptTemplateTypeOptions"
			)
	)
	assert.ok(options)
	const { receiptTemplateTypeOptions } = evaluate(options.getText(source))
	const labels = Object.fromEntries(
		receiptTemplateTypeOptions.map(option => [option.value, option.label])
	)
	assert.equal(labels.vat_exempt_invoice, "VAT Invoice - VAT Exempt Sales (exempt)")
	assert.equal(labels.vat_zero_rated_invoice, "VAT Invoice - Zero-Rated Sale (0% VAT)")
	assert.equal(labels.non_vat_invoice, "Non-VAT Invoice")
	assert.equal(labels.non_vat_mixed_invoice, "Non-VAT Invoice - Mixed Sales Transaction")
	assert.equal(labels.vat_invoice, "VAT Invoice")
	assert.equal(labels.payment_receipt, "Payment Receipt")
	assert.deepEqual(Object.keys(labels).sort(), [
		"non_vat_invoice",
		"non_vat_mixed_invoice",
		"payment_receipt",
		"vat_exempt_invoice",
		"vat_invoice",
		"vat_zero_rated_invoice",
	])
})

test("the template editor lists every invoice title and does not hide titles behind issuing scope", () => {
	const path = resolve(
		root,
		"apps/web/features/sales-invoice-official-receipt/components/receipt-template-editor.tsx"
	)
	const source = readFileSync(path, "utf8")
	assert.match(source, /Sales Invoice/)
	assert.match(source, /Service Invoice/)
	assert.match(source, /Commercial Invoice/)
	assert.doesNotMatch(source, /issuingScope === "goods_and_services" && templateType/)
	const titles = source.match(/export const invoiceDocumentTitleOptions = \[([\s\S]*?)\]/)?.[1]
	assert.ok(titles)
	for (const title of ["Sales Invoice", "Service Invoice", "Commercial Invoice"])
		assert.match(titles, new RegExp(title))
})
