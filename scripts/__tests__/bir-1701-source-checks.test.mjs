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
		readFileSync(
			resolve(root, "apps/web/app/(site)/(workspace)/accounting/bir-forms/1701-source-checks.tsx"),
			"utf8"
		),
		{ compilerOptions: { module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX } }
	).outputText,
	{
		module,
		exports: module.exports,
		require(name) {
			assert.equal(name, "react/jsx-runtime")
			const jsx = (type, props) => ({ type, props })
			return { jsx, jsxs: jsx }
		},
	}
)
const { Bir1701SourceChecks } = module.exports
function texts(node) {
	if (node == null || typeof node === "boolean") return ""
	if (typeof node !== "object") return String(node)
	if (Array.isArray(node)) return node.map(texts).join(" ")
	return texts(node.props?.children)
}

test("older saved 1701 source snapshots render without a new source inventory", () => {
	assert.equal(Bir1701SourceChecks({ review: {} }), null)
	assert.equal(Bir1701SourceChecks({ review: { sourceChecks: [] } }), null)
})

test("source review preserves evidence reasons and distinguishes missing records from confirmed zero", () => {
	const checks = [
		{
			source: "profile",
			label: "Registered identity",
			status: "available",
			recordCount: 1,
			reason: "Saved registration fields supplied.",
		},
		{
			source: "returns",
			label: "Quarterly income-tax returns",
			status: "missing",
			recordCount: 0,
			reason: "No quarterly returns found; no tax payment is assumed.",
		},
		{
			source: "withholding",
			label: "Invoice withholding",
			status: "review_required",
			recordCount: 2,
			reason: "Reconcile the received certificates before claiming credits.",
		},
		{
			source: "payroll",
			label: "Compensation evidence",
			status: "unsupported",
			reason: "Supply attributable Form 2316 records.",
		},
	]
	const tree = Bir1701SourceChecks({ review: { sourceChecks: checks } })
	assert.equal(tree.type, "details")
	assert.equal(tree.props.open, undefined)
	const content = texts(tree)
	for (const check of checks) {
		assert.ok(content.includes(check.label))
		assert.ok(content.includes(check.reason))
	}
	for (const expected of [
		"Available",
		"No records found",
		"Review required",
		"Supporting records needed",
		"0 records",
		"2 records",
	])
		assert.ok(content.includes(expected), expected)
	assert.equal(content.includes("undefined records"), false)
})
