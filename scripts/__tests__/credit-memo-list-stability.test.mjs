// A background refresh of the branch directory must not switch the invoice
// list off and on: that aborted the list request already in flight
// (net::ERR_ABORTED in Chrome). The screen still hides the list until the
// refresh finishes. The fixture is the one in credit-memo-workspace.test.mjs.
import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import { createRequire } from "node:module"
import { resolve } from "node:path"
import test from "node:test"
import vm from "node:vm"

const root = resolve(import.meta.dirname, "../..")
const ts = createRequire(resolve(root, "package.json"))("typescript")
const component =
	"apps/web/features/sales-invoice-official-receipt/components/credit-memo-workspace.tsx"
const jsx = (type, props, key) => ({ type, props, key })
const names = new Proxy({}, { get: (_, key) => String(key) })
const source = ts.createSourceFile(
	"credit-panel.tsx",
	readFileSync(
		resolve(
			root,
			"apps/web/features/sales-invoice-official-receipt/components/invoice-credit-panel.tsx"
		),
		"utf8"
	),
	ts.ScriptTarget.Latest,
	true,
	ts.ScriptKind.TSX
)
const helper = source.statements.find(
	node => ts.isFunctionDeclaration(node) && node.name?.text === "isCreditEligibleInvoice"
)
const eligibilityModule = { exports: {} }
vm.runInNewContext(
	ts.transpileModule(helper.getText(source), {
		compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
	}).outputText,
	{ module: eligibilityModule, exports: eligibilityModule.exports }
)
const eligible = eligibilityModule.exports.isCreditEligibleInvoice
const invoice = (overrides = {}) => ({
	id: 42,
	companyId: "company-a",
	branchId: 2,
	invoiceNo: "QEI-000042",
	primaryDocumentNo: "QEI-000042",
	transactionDate: "2026-12-03",
	status: "posted",
	postingStatus: "posted",
	paymentStatus: "unpaid",
	recordOrigin: "system",
	lineItems: [],
	payments: [],
	...overrides,
})
function nodes(value) {
	return Array.isArray(value)
		? value.flatMap(nodes)
		: value && typeof value === "object"
			? [value, ...nodes(value.props?.children)]
			: []
}
function text(value) {
	if (Array.isArray(value)) return value.map(text).join(" ")
	if (value === null || value === undefined || typeof value === "boolean") return ""
	return typeof value === "object" ? text(value.props?.children) : String(value)
}

function fixture() {
	const state = {
		props: { companyId: "company-a", userId: "user-a" },
		auth: {
			isPending: false,
			data: {
				user: {
					id: "user-a",
					companyId: "company-a",
					role: "accountant",
					isAdmin: false,
					isReadOnlyWorkspace: false,
				},
			},
		},
		workspace: {
			branchId: null,
			identity: { userId: "user-a", companyId: "company-a" },
			isSwitching: false,
			isStale: false,
		},
		online: true,
		queries: [],
		requests: [],
		refetches: [],
		jsonReads: 0,
		directory: { data: { actorBranchId: null, branches: [] } },
		list: { data: [invoice()] },
		detail: { data: invoice() },
		response: { ok: true, headers: new Headers(), body: [] },
	}
	const slots = []
	let cursor = 0,
		tree
	const options = kind => ({
		queryOptions: ({ input } = {}) => ({ kind, queryKey: [kind, { input }] }),
	})
	const imports = {
		"react": {
			useSyncExternalStore: () => state.online,
			useState(initial) {
				const index = cursor++
				if (!(index in slots)) slots[index] = typeof initial === "function" ? initial() : initial
				return [
					slots[index],
					value => {
						slots[index] = typeof value === "function" ? value(slots[index]) : value
					},
				]
			},
		},
		"@tanstack/react-query": {
			useQuery(options) {
				state.queries.push(options)
				return {
					isError: false,
					isFetching: false,
					isPending: false,
					isPlaceholderData: false,
					fetchStatus: "idle",
					...state[options.kind],
					refetch: async () => {
						state.refetches.push(options.kind)
					},
				}
			},
		},
		"@/services/orpc/client": {
			orpc: {
				einvoiceFunctional: { branchDirectory: options("directory") },
				salesInvoices: { list: options("list"), get: options("detail") },
			},
		},
		"@/services/better-auth/auth-client": { authClient: { useSession: () => state.auth } },
		"@/features/branch-workspaces/components/branch-workspaces-provider": {
			useBranchWorkspaces: () => state.workspace,
		},
		"@/core/lib/app-access": { extractAppRole: user => user?.role ?? null },
		"@/core/lib/utils": { getApiUrl: () => "/api/v1" },
		"./invoice-credit-panel": {
			InvoiceCreditPanel: "InvoiceCreditPanel",
			isCreditEligibleInvoice: eligible,
		},
		"./credit-memo-workspace.module.css": { default: names },
	}
	const module = { exports: {} }
	vm.runInNewContext(
		ts.transpileModule(readFileSync(resolve(root, component), "utf8"), {
			compilerOptions: {
				module: ts.ModuleKind.CommonJS,
				target: ts.ScriptTarget.ES2022,
				jsx: ts.JsxEmit.ReactJSX,
			},
		}).outputText,
		{
			module,
			exports: module.exports,
			URLSearchParams,
			navigator: {
				get onLine() {
					return state.online
				},
			},
			fetch: async (url, options) => {
				state.requests.push({ url, ...options })
				return {
					...state.response,
					json: async () => {
						state.jsonReads++
						return state.response.body
					},
				}
			},
			require(name) {
				if (name === "react/jsx-runtime") return { jsx, jsxs: jsx, Fragment: "Fragment" }
				if (name.startsWith("@/core/components/ui/")) return names
				assert.ok(Object.hasOwn(imports, name), `Unexpected import ${name}`)
				return imports[name]
			},
		}
	)
	state.render = () => {
		cursor = 0
		tree = module.exports.CreditMemoWorkspace(state.props)
		return tree
	}
	state.nodes = () => nodes(tree)
	state.text = () => text(tree)
	state.panel = () => state.nodes().find(node => node.type === "InvoiceCreditPanel")
	state.query = kind => state.queries.filter(query => query.kind === kind).at(-1)
	state.pick = id => {
		const select = state.nodes().find(node => node.props.id === "credit-memo-invoice")
		assert.ok(select)
		select.props.onChange({ target: { value: String(id) } })
		state.render()
	}
	state.button = label => {
		const button = state.nodes().find(node => node.type === "Button" && text(node) === label)
		assert.ok(button, `${label} exists`)
		return button
	}
	state.render()
	return state
}

test("a background refresh of the branch directory keeps the list enabled with the same key", () => {
	const f = fixture()
	f.directory.data.actorBranchId = 2
	f.render()
	const before = f.query("list")
	assert.equal(before.enabled, true)
	assert.equal(f.query("list").queryKey.at(-1).actorBranchId, 2)

	// The directory refreshes in the background (same scope, data kept).
	f.directory.isFetching = true
	f.render()
	const during = f.query("list")
	assert.equal(during.enabled, true, "the list stays enabled, so nothing is aborted")
	assert.deepEqual(during.queryKey, before.queryKey, "same key, so no new request")
	// Still nothing shown from a scope being refreshed.
	assert.equal(
		f.nodes().find(node => node.props.id === "credit-memo-invoice"),
		undefined
	)
	assert.equal(f.panel(), undefined)

	f.directory.isFetching = false
	f.render()
	assert.deepEqual(f.query("list").queryKey, before.queryKey)
	assert.ok(f.nodes().find(node => node.props.id === "credit-memo-invoice"))
})

test("a directory that failed, is pending, placeholder or paused still disables the list", () => {
	for (const flags of [
		{ isError: true },
		{ isPending: true },
		{ isPlaceholderData: true },
		{ fetchStatus: "paused" },
	]) {
		const f = fixture()
		Object.assign(f.directory, flags)
		f.render()
		assert.equal(f.query("list").enabled, false, JSON.stringify(flags))
	}
})

test("a new branch scope from the refresh is a new list key", () => {
	const f = fixture()
	f.directory.data.actorBranchId = 2
	f.render()
	const before = f.query("list").queryKey
	f.directory.data = { actorBranchId: 3, branches: [] }
	f.render()
	assert.notDeepEqual(f.query("list").queryKey, before)
	assert.equal(f.query("list").queryKey.at(-1).actorBranchId, 3)
})
