import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import { createRequire } from "node:module"
import { resolve } from "node:path"
import test from "node:test"
import vm from "node:vm"

const root = resolve(import.meta.dirname, "../..")
const ts = createRequire(resolve(root, "package.json"))("typescript")
const jsx = (type, props) => ({ type, props })
function nodes(value) {
	if (Array.isArray(value)) return value.flatMap(nodes)
	if (!value || typeof value !== "object") return []
	if (typeof value.type === "function") return nodes(value.type(value.props))
	return [value, ...nodes(value.props?.children)]
}
function content(value) {
	return nodes(value)
		.flatMap(node =>
			[node.props?.children]
				.flat()
				.filter(item => typeof item === "string" || typeof item === "number")
		)
		.join(" ")
}
function fixture(error = false) {
	const options = [],
		states = []
	const data = {
		hasMore: true,
		nextAfterInvoiceId: 7,
		rows: [
			{
				invoiceId: 7,
				invoiceNo: "LOCAL-007",
				invoiceStatus: "posted",
				evidenceScope: "retained_certification",
				retainedSubmissionCount: 1,
				retainedStatuses: ["needs_review"],
				issues: ["RETAINED_REJECTED"],
			},
		],
	}
	const module = { exports: {} }
	vm.runInNewContext(
		ts.transpileModule(
			readFileSync(
				resolve(
					root,
					"apps/web/features/offline/components/invoice-reconciliation-diagnostics.tsx"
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
				if (name === "react")
					return {
						useState: initial => [
							initial,
							setter => states.push(typeof setter === "function" ? setter(initial) : setter),
						],
					}
				if (name === "@tanstack/react-query")
					return {
						useQuery: option => {
							options.push(option)
							return { data, isError: error, isPending: false, isFetching: false }
						},
					}
				if (name.endsWith("branch-workspaces-provider"))
					return { useOptionalBranchWorkspaces: () => ({ scopeKey: "verified-scope" }) }
				if (name.endsWith("orpc/client"))
					return { orpc: { birEis: { reconciliation: { queryOptions: value => value } } } }
				if (name.startsWith("@/core/components/")) return new Proxy({}, { get: (_, key) => key })
				throw new Error(`Unexpected diagnostics import: ${name}`)
			},
		}
	)
	const rendered = nodes(module.exports.InvoiceReconciliationDiagnostics())
	return { rendered, options, states, text: content(rendered) }
}

test("normal reconciliation entry displays retained rejection separately from gated current acceptance", () => {
	const f = fixture()
	assert.match(f.text, /LOCAL-007/)
	assert.match(f.text, /marked rejected/)
	assert.match(f.text, /do not prove current standalone acceptance/)
	assert.match(f.text, /not treated as missing transmission/)
	assert.equal(f.options[0].input.limit, 25)
	assert.equal(f.options[0].networkMode, "always")
	assert.equal(f.options[0].retry, false)
})

test("bounded Next page uses only the returned cursor and has no repair or transmission action", () => {
	const f = fixture()
	const buttons = f.rendered.filter(node => node.type === "Button")
	assert.deepEqual(
		buttons.map(button => button.props.children),
		["Previous", "Next"]
	)
	assert.equal(buttons[0].props.disabled, true)
	buttons[1].props.onClick()
	assert.deepEqual(Array.from(f.states[0]), [7])
})

test("failed evidence read hides stale retained results and disables forward pagination", () => {
	const f = fixture(true)
	assert.match(f.text, /could not be loaded/)
	assert.doesNotMatch(f.text, /LOCAL-007|marked rejected/)
	assert.equal(
		f.rendered.find(node => node.type === "Button" && node.props.children === "Next").props
			.disabled,
		true
	)
})
