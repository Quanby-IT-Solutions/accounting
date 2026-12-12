import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import { createRequire } from "node:module"
import { resolve } from "node:path"
import test from "node:test"
import vm from "node:vm"

const root = resolve(import.meta.dirname, "../..")
const ts = createRequire(resolve(root, "package.json"))("typescript")
const jsx = (type, props) => ({ type, props })
const module = { exports: {} }
vm.runInNewContext(
	ts.transpileModule(
		readFileSync(
			resolve(
				root,
				"apps/web/features/sales-invoice-official-receipt/components/invoice-preview-skeleton.tsx"
			),
			"utf8"
		),
		{
			compilerOptions: {
				module: ts.ModuleKind.CommonJS,
				target: ts.ScriptTarget.ES2022,
				jsx: ts.JsxEmit.ReactJSX,
			},
		}
	).outputText,
	{
		module,
		exports: module.exports,
		require(name) {
			if (name === "react/jsx-runtime") return { jsx, jsxs: jsx }
			assert.equal(name, "@/core/components/ui/skeleton")
			return {
				Skeleton: props => jsx("div", { ...props, "data-slot": "skeleton", "aria-hidden": "true" }),
			}
		},
	}
)
function nodes(value) {
	if (Array.isArray(value)) return value.flatMap(nodes)
	if (!value || typeof value !== "object") return []
	if (typeof value.type === "function") return nodes(value.type(value.props))
	return [value, ...nodes(value.props?.children)]
}

test("the document placeholder announces its loading reason once and contains no actionable or financial content", () => {
	const tree = module.exports.InvoicePreviewSkeleton({
		label: "Loading invoice template settings…",
	})
	const rendered = nodes(tree)
	assert.equal(tree.props.role, "status")
	assert.equal(tree.props["aria-label"], "Loading invoice template settings…")
	assert.equal(tree.props["aria-busy"], "true")
	assert.equal(rendered.filter(node => node.props.role === "status").length, 1)
	assert.equal(
		rendered.filter(node => ["input", "button", "a", "iframe"].includes(node.type)).length,
		0
	)
	const placeholders = rendered.filter(node => node.props["data-slot"] === "skeleton")
	assert.ok(placeholders.length > 5)
	assert.ok(placeholders.every(node => node.props["aria-hidden"] === "true"))
	assert.doesNotMatch(JSON.stringify(tree), /₱|0\.00|Invoice No\./)
})
