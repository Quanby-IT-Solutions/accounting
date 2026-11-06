import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import { createRequire } from "node:module"
import { resolve } from "node:path"
import test from "node:test"
import vm from "node:vm"

const root = resolve(import.meta.dirname, "../..")
const ts = createRequire(resolve(root, "package.json"))("typescript")
const jsx = (type, props) => ({ type, props })
const components = new Proxy({}, { get: (_, name) => name })
const filename = resolve(root, "apps/web/app/(site)/(workspace)/accounting/bir-reports/page.tsx")
const code = ts.transpileModule(readFileSync(filename, "utf8"), {
	compilerOptions: {
		module: ts.ModuleKind.CommonJS,
		target: ts.ScriptTarget.ES2022,
		jsx: ts.JsxEmit.ReactJSX,
		esModuleInterop: true,
	},
}).outputText

function page(reports) {
	const mutations = []
	const module = { exports: {} }
	vm.runInNewContext(code, {
		module,
		exports: module.exports,
		require(name) {
			if (name === "react/jsx-runtime") return { jsx, jsxs: jsx }
			if (name === "react")
				return {
					useState: initial => [initial, () => {}],
					useEffect() {},
					useMemo: compute => compute(),
				}
			if (name === "next/link") return { __esModule: true, default: "Link" }
			if (name.startsWith("@hugeicons/") || name.startsWith("@/core/components/")) return components
			if (name === "@/services/realtime/use-realtime-refresh") return { useRealtimeRefresh() {} }
			if (name === "@/features/accounting-fmis/accounting-modules")
				return { ACCOUNTING_MODULES: [{ slug: "bir-reports", title: "BIR Reports" }] }
			if (name === "@/features/accounting-fmis/components/finance-summary-strip") return components
			if (name === "@/features/bir-compliance/api/use-bir-compliance")
				return new Proxy(
					{
						useBirReportsQuery: () => ({ data: reports }),
						useBirReportQuery: () => ({ data: null }),
					},
					{
						get: (target, key) =>
							target[key] ??
							(() => ({
								isPending: false,
								mutate: value => mutations.push({ key, value }),
								mutateAsync: async value => mutations.push({ key, value }),
							})),
					}
				)
			throw new Error(`Unexpected report-page import: ${name}`)
		},
	})
	return { tree: module.exports.default(), mutations }
}
function nodes(value) {
	if (Array.isArray(value)) return value.flatMap(nodes)
	if (!value || typeof value !== "object") return []
	return [value, ...nodes(value.props?.children), ...nodes(value.props?.render)]
}
function text(value) {
	if (Array.isArray(value)) return value.map(text).join("")
	if (value === null || value === undefined || typeof value === "boolean") return ""
	return typeof value === "object" ? text(value.props?.children) : String(value)
}
function report(id, reportType, status) {
	return {
		id,
		reportType,
		status,
		periodStart: "2026-07-01",
		periodEnd: "2026-09-30",
		summary: { sourceCount: 1, percentageTaxDue: "30.00" },
	}
}

test("every non-voided 2551Q run opens its exact source report without changing status", () => {
	const statuses = ["draft", "generated", "reviewed", "finalized", "submitted"]
	const { tree, mutations } = page(
		statuses.map((status, index) => report(23 + index, "2551Q", status))
	)
	const actions = nodes(tree).filter(
		node => node.type === "Button" && text(node) === "Open 2551Q Form"
	)
	assert.equal(actions.length, statuses.length)
	for (const [index, action] of actions.entries()) {
		assert.equal(action.props.nativeButton, false)
		assert.equal(action.props.onClick, undefined)
		assert.equal(action.props.render.type, "Link")
		assert.equal(
			action.props.render.props.href,
			`/accounting/bir-forms/2551q?reportRunId=${23 + index}`
		)
	}
	assert.deepEqual(mutations, [])
})

test("voided runs and other return types have no 2551Q form action", () => {
	const { tree } = page([
		report(26, "2551Q", "voided"),
		report(27, "2550Q", "finalized"),
		report(28, "0605", "generated"),
	])
	assert.equal(nodes(tree).filter(node => node.type === "Link").length, 0)
})

test("opening the finalized 2551Q form preserves separate submission and payment actions", () => {
	const { tree, mutations } = page([report(26, "2551Q", "finalized")])
	const buttons = nodes(tree).filter(node => node.type === "Button")
	const form = buttons.find(node => text(node) === "Open 2551Q Form")
	assert.equal(form.props.render.props.href, "/accounting/bir-forms/2551q?reportRunId=26")
	assert.ok(buttons.some(node => text(node) === "Create payment form"))
	const submit = buttons.find(node => text(node) === "Mark Submitted")
	assert.equal(typeof submit.props.onClick, "function")
	assert.deepEqual(mutations, [])
	submit.props.onClick()
	assert.equal(mutations.length, 1)
	assert.equal(mutations[0].key, "useSetBirReportStatusMutation")
	assert.equal(mutations[0].value.id, 26)
	assert.equal(mutations[0].value.status, "submitted")
})

test("report-list cache keys isolate accounts while preserving report mutation invalidation", async () => {
	let identity = { session: { user: { id: "actor-a" } }, isLoading: false }
	const invalidated = []
	const module = { exports: {} }
	const source = ts.transpileModule(
		readFileSync(
			resolve(root, "apps/web/features/bir-compliance/api/use-bir-compliance.ts"),
			"utf8"
		),
		{ compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }
	).outputText
	vm.runInNewContext(source, {
		module,
		exports: module.exports,
		require(name) {
			if (name === "@tanstack/react-query")
				return {
					useQuery: options => options,
					useMutation: options => options,
					useQueryClient: () => ({ invalidateQueries: options => invalidated.push(options) }),
				}
			if (name === "@/services/better-auth/context/auth-provider")
				return { useAuth: () => identity }
			if (name === "@/services/orpc/client")
				return {
					orpc: {
						birReports: {
							list: {
								queryOptions: options => ({
									...options,
									queryKey: ["birReports", "list", { input: options.input }],
								}),
							},
							generate: { mutationOptions: options => options },
							key: () => ["birReports"],
						},
					},
				}
			throw new Error(`Unexpected report-query import: ${name}`)
		},
	})
	const { useBirReportsQuery, useGenerateBirReportMutation } = module.exports
	const first = useBirReportsQuery({ reportType: "2551Q" })
	identity = { session: { user: { id: "actor-b" } }, isLoading: false }
	const second = useBirReportsQuery({ reportType: "2551Q" })
	assert.equal(first.enabled, true)
	assert.equal(second.enabled, true)
	assert.equal(first.queryKey.at(-1).actorId, "actor-a")
	assert.equal(second.queryKey.at(-1).actorId, "actor-b")
	assert.notEqual(JSON.stringify(first.queryKey), JSON.stringify(second.queryKey))
	assert.deepEqual(JSON.parse(JSON.stringify(first.queryKey.slice(0, -1))), [
		"birReports",
		"list",
		{ input: { reportType: "2551Q" } },
	])
	assert.equal(useBirReportsQuery({}, false).enabled, false)
	identity = { session: { user: { id: "actor-b" } }, isLoading: true }
	assert.equal(useBirReportsQuery().enabled, false)
	identity = { session: null, isLoading: false }
	const signedOut = useBirReportsQuery()
	assert.equal(signedOut.enabled, false)
	assert.equal(signedOut.queryKey.at(-1).actorId, null)
	await useGenerateBirReportMutation().onSuccess()
	assert.deepEqual(JSON.parse(JSON.stringify(invalidated)), [{ queryKey: ["birReports"] }])
})
