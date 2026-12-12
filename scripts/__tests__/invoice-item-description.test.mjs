import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import { createRequire } from "node:module"
import { resolve } from "node:path"
import test from "node:test"
import vm from "node:vm"

const root = resolve(import.meta.dirname, "../..")
const ts = createRequire(resolve(root, "package.json"))("typescript")

function renderDescription(lineItems) {
	const source = readFileSync(
		resolve(
			root,
			"apps/web/features/sales-invoice-official-receipt/components/invoice-item-description.tsx"
		),
		"utf8"
	)
	const exports = {}
	const jsx = (type, props) => ({ type, props })
	vm.runInNewContext(
		ts.transpileModule(source, {
			compilerOptions: { module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX },
		}).outputText,
		{
			exports,
			require(name) {
				if (name === "react/jsx-runtime") return { jsx, jsxs: jsx }
				if (name === "@/core/components/ui/tooltip")
					return Object.fromEntries(
						["Tooltip", "TooltipContent", "TooltipTrigger"].map(part => [part, part])
					)
				throw new Error(`Unexpected import: ${name}`)
			},
		}
	)
	return exports.InvoiceItemDescription({ lineItems })
}

test("the invoice register places item descriptions immediately after Customer", () => {
	const page = readFileSync(
		resolve(root, "apps/web/app/(site)/(workspace)/accounting/sales-invoice/page.tsx"),
		"utf8"
	)
	assert.ok(
		/Customer<\/TableHead>\s*<TableHead[^>]*>\s*Item description\s*<\/TableHead>/.test(page),
		"Item description follows the Customer table heading"
	)
	assert.ok(
		/registerCustomerName\(invoice\)\}\s*<\/TableCell>\s*<TableCell data-label="Item description">\s*<InvoiceItemDescription\s+lineItems=\{invoice\.lineItems\}/.test(
			page
		),
		"Each row displays saved item descriptions beside the customer"
	)
	assert.ok(/const invoiceColumnCount = showAdditionalColumns \? 11 : 8/.test(page))
})

test("a keyboard-focusable preview exposes every saved description in the tooltip", () => {
	const first = "Custom maintenance for the accounting system"
	const second = "Replacement fittings\nRequired for the second floor"
	const preview = renderDescription([
		{ description: ` ${first} ` },
		{ description: "   " },
		{ description: second },
	])
	const [trigger, content] = preview.props.children
	assert.equal(trigger.type, "TooltipTrigger")
	assert.equal(trigger.props.render.props.tabIndex, 0)
	assert.match(trigger.props.render.props.className, /\btruncate\b/)
	assert.equal(trigger.props.children, `${first} · ${second}`)
	assert.equal(content.type, "TooltipContent")
	assert.equal(content.props.children, `${first}\n${second}`)
})

test("legacy invoices without descriptions keep a readable fallback without a tooltip", () => {
	for (const lineItems of [undefined, [], [{ description: "\n " }]]) {
		const preview = renderDescription(lineItems)
		assert.equal(preview.type, "span")
		const [dash, label] = preview.props.children
		assert.equal(dash.props.children, "—")
		assert.equal(label.props.children, "No item description")
	}
})
