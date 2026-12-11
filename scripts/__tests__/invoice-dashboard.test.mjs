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
			data: { user: { id: "user-a", companyId: "company-a" } },
		},
		workspace: {
			branchId: null,
			identity: { userId: "user-a", companyId: "company-a" },
			isSwitching: false,
			isStale: false,
		},
		online: true,
		queries: [],
		refetches: 0,
		directory: {
			data: {
				actorBranchId: null,
				branches: [
					{ id: 1, name: "Head office", code: "00000" },
					{ id: 2, name: "Branch two", code: "00002" },
				],
			},
			isPending: false,
			isFetching: false,
			isError: false,
			isPlaceholderData: false,
			fetchStatus: "idle",
		},
	}
	const module = { exports: {} }
	const imports = {
		"react": { useSyncExternalStore: () => state.online },
		"next/link": { default: "Link" },
		"@tanstack/react-query": {
			useQuery(options) {
				state.queries.push(options)
				return {
					...state.directory,
					async refetch() {
						state.refetches++
					},
				}
			},
		},
		"@/core/components/ui/button": { Button: "Button" },
		"@/core/components/loading/invoice-logo-loader": {
			InvoiceLogoLoader: "InvoiceLogoLoader",
		},
		"@/services/better-auth/auth-client": { authClient: { useSession: () => state.auth } },
		"@/services/orpc/client": {
			orpc: {
				einvoiceFunctional: {
					branchDirectory: { queryOptions: () => ({ queryKey: ["branch-directory"] }) },
				},
			},
		},
		"@/features/branch-workspaces/components/branch-workspaces-provider": {
			useBranchWorkspaces: () => state.workspace,
		},
		"@/features/sales-invoice-official-receipt/components/invoice-report-panel": {
			InvoiceReportPanel: "InvoiceReportPanel",
		},
		"./invoice-dashboard.module.css": {
			default: new Proxy({}, { get: (_, key) => String(key) }),
		},
	}
	vm.runInNewContext(
		ts.transpileModule(
			readFileSync(
				resolve(root, "apps/web/features/dashboard/components/invoice-dashboard.tsx"),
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
				if (name === "react/jsx-runtime") return { jsx, jsxs: jsx, Fragment: "Fragment" }
				assert.ok(Object.hasOwn(imports, name), `Unexpected dashboard import: ${name}`)
				return imports[name]
			},
		}
	)
	state.render = () => module.exports.InvoiceDashboard(state.props)
	state.panel = tree => nodes(tree).find(node => node.type === "InvoiceReportPanel")
	return state
}

test("the dedicated dashboard mounts the report with the verified identity and scoped branch query", () => {
	const f = fixture()
	const tree = f.render()
	const panel = f.panel(tree)
	assert.equal(panel.props.companyId, "company-a")
	assert.equal(panel.props.userId, "user-a")
	assert.equal(panel.props.branchesReady, true)
	assert.equal(panel.props.branches.length, 2)
	assert.equal(panel.props.initialLoadingFallback.type, "InvoiceLogoLoader")
	assert.equal(f.queries[0].enabled, true)
	assert.match(JSON.stringify(f.queries[0].queryKey), /company-a.*user-a/)
	assert.equal(f.queries[0].retry, false)
	assert.equal(nodes(tree).filter(node => node.type === "h1").length, 1)
	assert.match(text(tree), /Invoice dashboard/)
	const action = nodes(tree).find(node => node.type === "Button")
	assert.equal(action.props.render.props.href, "/accounting/sales-invoice")
})

for (const [label, change] of [
	["pending authentication", f => (f.auth.isPending = true)],
	["expired session", f => (f.auth.data = null)],
	["another signed-in user", f => (f.auth.data.user.id = "user-b")],
	["another session company", f => (f.auth.data.user.companyId = "company-b")],
	["another workspace company", f => (f.workspace.identity.companyId = "company-b")],
	["another workspace user", f => (f.workspace.identity.userId = "user-b")],
	["switching workspace", f => (f.workspace.isSwitching = true)],
	["stale workspace", f => (f.workspace.isStale = true)],
	["missing company", f => (f.props.companyId = "")],
]) {
	test(`${label} hides mounted financial data and disables branch reads`, () => {
		const f = fixture()
		assert.ok(f.panel(f.render()), "baseline data is mounted before the state changes")
		change(f)
		const tree = f.render()
		assert.equal(f.panel(tree), undefined)
		assert.equal(f.queries.at(-1).enabled, false)
		assert.ok(
			nodes(tree).some(node => node.props.role === "status" || node.type === "InvoiceLogoLoader")
		)
	})
}

for (const [label, change] of [
	["pending authentication", f => (f.auth.isPending = true)],
	["initial connection check", f => (f.online = null)],
]) {
	test(`${label} shows only the branded loader before rendering the dashboard`, () => {
		const f = fixture()
		change(f)
		const tree = f.render()
		assert.equal(tree.type, "InvoiceLogoLoader")
		assert.equal(f.panel(tree), undefined)
		assert.equal(f.queries.at(-1).enabled, false)
	})
}

test("background branch refresh and offline reports do not cover the dashboard", () => {
	for (const online of [true, false]) {
		const f = fixture()
		f.online = online
		f.directory.isFetching = true
		const tree = f.render()
		assert.ok(f.panel(tree))
		assert.equal(
			nodes(tree).some(node => node.type === "InvoiceLogoLoader"),
			false
		)
	}
})

test("branch options respect the fresh directory's actor restriction", () => {
	const f = fixture()
	f.directory.data.actorBranchId = 2
	const panel = f.panel(f.render())
	assert.deepEqual(
		panel.props.branches.map(branch => branch.id),
		[2]
	)
})

for (const [label, flags] of [
	["refreshing", { isFetching: true }],
	["loading", { isPending: true }],
	["placeholder", { isPlaceholderData: true }],
	["paused", { fetchStatus: "paused" }],
	["error", { isError: true }],
]) {
	test(`${label} branch reads cannot expose last-loaded filter labels`, () => {
		const f = fixture()
		Object.assign(f.directory, flags)
		const panel = f.panel(f.render())
		assert.equal(panel.props.branchesReady, false)
		assert.equal(panel.props.branches.length, 0)
	})
}

test("offline disables directory reads and lets the report show its own offline state", () => {
	const f = fixture()
	f.online = false
	const panel = f.panel(f.render())
	assert.equal(f.queries[0].enabled, false)
	assert.equal(panel.props.branchesReady, false)
	assert.equal(panel.props.branches.length, 0)
})

test("branch errors offer an explicit retry without changing the report's company scope", async () => {
	const f = fixture()
	f.directory.isError = true
	const tree = f.render()
	const retry = nodes(tree).find(node => text(node) === "Retry branch filters")
	assert.ok(retry)
	await retry.props.onClick()
	assert.equal(f.refetches, 1)
	assert.equal(f.panel(tree).props.companyId, "company-a")
})

test("an administrator selected branch limits dashboard choices and binds the report workspace", () => {
	const f = fixture()
	f.workspace.branchId = 2
	const panel = f.panel(f.render())
	assert.deepEqual(
		panel.props.branches.map(branch => branch.id),
		[2]
	)
	assert.equal(panel.props.workspaceBranchId, 2)
})
