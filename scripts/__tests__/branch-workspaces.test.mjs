import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import { createRequire } from "node:module"
import { resolve } from "node:path"
import test from "node:test"
import vm from "node:vm"

const root = resolve(import.meta.dirname, "../..")
const ts = createRequire(resolve(root, "package.json"))("typescript")
function load(path, imports = {}, globals = {}) {
	const module = { exports: {} }
	vm.runInNewContext(
		ts.transpileModule(readFileSync(resolve(root, path), "utf8"), {
			compilerOptions: {
				module: ts.ModuleKind.CommonJS,
				target: ts.ScriptTarget.ES2022,
				jsx: ts.JsxEmit.ReactJSX,
			},
		}).outputText,
		{
			module,
			exports: module.exports,
			URL,
			Request,
			Headers,
			AbortController,
			AbortSignal,
			...globals,
			require(name) {
				assert.ok(Object.hasOwn(imports, name), `Unexpected ${name}`)
				return imports[name]
			},
		}
	)
	return module.exports
}
function nodes(v) {
	return Array.isArray(v)
		? v.flatMap(nodes)
		: v && typeof v === "object"
			? [v, ...nodes(v.props?.children)]
			: []
}
function text(v) {
	return Array.isArray(v)
		? v.map(text).join("")
		: v == null || typeof v === "boolean"
			? ""
			: typeof v === "object"
				? text(v.props?.children)
				: String(v)
}
const sessionImports = {
	"@/features/client-workspaces/lib/workspace-session": {
		isWorkspaceApi: (url, origin) =>
			url.origin === origin && url.pathname.startsWith("/api/") && !url.pathname.includes("/auth/"),
	},
}
const policy = load(
	"apps/web/features/branch-workspaces/lib/branch-workspace-session.ts",
	sessionImports
)
const directory = {
	companyId: "company-a",
	isAdmin: true,
	assignedBranchId: null,
	branches: [
		{ id: 1, name: "Head office", code: "000", isHeadOffice: true },
		{ id: 2, name: "Branch two", code: "002", isHeadOffice: false },
	],
}

test("branch preferences and query scopes cannot select a foreign or malformed branch", () => {
	for (const value of [0, -1, 3, "2", {}, Infinity])
		assert.equal(policy.validBranchPreference(value, [1, 2]), null)
	assert.equal(policy.validBranchPreference(2, [1, 2]), 2)
	const identity = { userId: "u", companyId: "a", sessionId: "s" }
	assert.notEqual(policy.branchWorkspaceKey(identity, 1), policy.branchWorkspaceKey(identity, 2))
	assert.notEqual(
		policy.branchWorkspaceKey(identity, 1),
		policy.branchWorkspaceKey({ ...identity, companyId: "b" }, 1)
	)
})
test("the tab guard binds company and selected branch without changing queued request bytes", async () => {
	const requests = []
	let branch = 2
	const original = async (input, options) => {
		requests.push({ input, options })
		return new Response("ok")
	}
	const host = {
		fetch: original,
		location: { href: "https://app.test/accounting/sales-invoice", origin: "https://app.test" },
	}
	const stop = policy.installBranchWorkspaceGuard(
		host,
		{ userId: "u", companyId: "c" },
		() => branch
	)
	const body = '{"branchId":1,"invoiceNo":"OFF-original"}'
	await host.fetch("/api/v1/invoices", {
		method: "POST",
		body,
		headers: { "x-workspace-branch-id": "999" },
	})
	assert.equal(requests[0].options.body, body)
	assert.equal(requests[0].options.headers.get("x-workspace-branch-id"), "2")
	assert.equal(requests[0].options.headers.get("x-workspace-company-id"), "c")
	branch = null
	await host.fetch("/api/v1/invoice-reports")
	assert.equal(requests[1].options.headers.get("x-workspace-branch-id"), "all")
	await host.fetch("https://other.test/api/v1/invoices")
	assert.equal(requests[2].options, undefined)
	await host.fetch("/api/v1/client-workspaces/switch", { method: "POST" })
	assert.equal(new Headers(requests[3].options.headers).has("x-workspace-branch-id"), false)
	stop()
	assert.equal(host.fetch, original)
})
test("branch directory rejects cached, malformed or denied responses", async () => {
	for (const response of [
		new Response("{}", { status: 403 }),
		Response.json(directory, { headers: { "X-QAcctg-Offline-Data": "1" } }),
		Response.json({ ...directory, branches: [{ id: 0 }] }),
	]) {
		const api = load(
			"apps/web/features/branch-workspaces/api/branch-workspaces.ts",
			{},
			{ fetch: async () => response }
		)
		await assert.rejects(api.loadBranchWorkspaces(), /verified/)
	}
	const requests = []
	const api = load(
		"apps/web/features/branch-workspaces/api/branch-workspaces.ts",
		{},
		{
			fetch: async (url, options) => {
				requests.push({ url, options })
				return Response.json(directory)
			},
		}
	)
	assert.equal((await api.loadBranchWorkspaces(undefined, 2)).companyId, "company-a")
	assert.equal(requests[0].options.cache, "no-store")
	assert.equal(requests[0].options.headers["x-workspace-branch-id"], "2")
})
async function mount({
	data = directory,
	preference,
	online = true,
	fail = false,
	onLoad,
	path = "/accounting/sales-invoice",
} = {}) {
	let cursor = 0,
		effectCursor = 0,
		dirty = false,
		tree
	const slots = [],
		deps = [],
		effects = [],
		cleanups = [],
		calls = [],
		events = [],
		preferences = new Map()
	let context
	const navigator = { onLine: online }
	const location = new URL(path, "https://app.test")
	location.reload = () => events.push("reload")
	const replacements = []
	if (preference !== undefined)
		preferences.set("qei:branch-workspace:user-a:company-a", JSON.stringify(preference))
	const runtime = {
		getState: async () => ({
			syncing: false,
			context: { userId: "user-a", companyId: "company-a", branchId: 1, expiresAt: "2030-01-01" },
		}),
		suspend: async () => events.push("suspend"),
		activate: async () => events.push("activate"),
	}
	const hooks = {
		createContext: () => (context = { Provider: "BranchContext", value: null }),
		useContext: c => c.value,
		useState(initial) {
			const i = cursor++
			if (!(i in slots)) slots[i] = typeof initial === "function" ? initial() : initial
			return [
				slots[i],
				v => {
					slots[i] = typeof v === "function" ? v(slots[i]) : v
					dirty = true
				},
			]
		},
		useRef(initial) {
			const i = cursor++
			if (!(i in slots)) slots[i] = { current: initial }
			return slots[i]
		},
		useTransition: () => [false, action => action()],
		useCallback: fn => fn,
		useMemo(fn, next) {
			const i = cursor++
			if (!slots[i] || next.some((v, k) => !Object.is(v, slots[i].deps[k])))
				slots[i] = { value: fn(), deps: next }
			return slots[i].value
		},
		useLayoutEffect(fn, next) {
			const i = effectCursor++
			if (!deps[i] || next.some((v, k) => !Object.is(v, deps[i][k]))) {
				deps[i] = next
				effects.push(() => {
					cleanups[i]?.()
					cleanups[i] = fn()
				})
			}
		},
	}
	const jsx = (type, props) => {
		if (type === "BranchContext") context.value = props.value
		return { type, props }
	}
	const imports = {
		"react": hooks,
		"react/jsx-runtime": { jsx, jsxs: jsx },
		"@hugeicons/core-free-icons": {
			Analytics01Icon: "Analytics01Icon",
			Location01Icon: "Location01Icon",
		},
		"@hugeicons/react": { HugeiconsIcon: "HugeiconsIcon" },
		"@tanstack/react-query": { QueryClientProvider: "QueryClientProvider" },
		"@/core/components/loading/workspace-route-skeleton": {
			WorkspaceRouteSkeleton: "WorkspaceRouteSkeleton",
		},
		"@/core/components/ui/button": { Button: "Button" },
		"@/core/components/ui/alert-dialog": new Proxy({}, { get: (_, key) => key }),
		"@/core/components/ui/select": new Proxy({}, { get: (_, key) => key }),
		"./branch-workspace-switcher.module.css": { default: {} },
		"@/services/tanstack-query/query-client": {
			createQueryClient: scope => ({
				scope,
				cancelQueries: async () => events.push("cancel"),
				clear: () => events.push("clear"),
			}),
		},
		"@/features/client-workspaces/lib/workspace-session": {
			installWorkspaceSessionGuard: () => ({ stop() {} }),
		},
		"@/features/offline/lib/offline-runtime": { startOfflineRuntime: () => runtime },
		"../api/branch-workspaces": {
			loadBranchWorkspaces: async (signal, selected) => {
				calls.push(selected)
				if (fail) throw new Error("Access denied")
				return onLoad ? onLoad(selected) : structuredClone(data)
			},
		},
		"../lib/branch-workspace-session": { ...policy, installBranchWorkspaceGuard: () => () => {} },
	}
	const mod = load(
		"apps/web/features/branch-workspaces/components/branch-workspaces-provider.tsx",
		imports,
		{
			navigator,
			window: {
				qacctgOffline: runtime,
				location,
				history: {
					replaceState(_state, _unused, url) {
						replacements.push(url)
						location.href = new URL(url, location).href
					},
				},
			},
			sessionStorage: {
				getItem: key => preferences.get(key) ?? null,
				setItem: (key, value) => preferences.set(key, value),
			},
		}
	)
	const input = {
		identity: { userId: "user-a", sessionId: "session-a", companyId: "company-a" },
		children: { type: "InvoicePage", props: { children: "Invoice contents" } },
	}
	function render() {
		dirty = false
		cursor = effectCursor = 0
		tree = mod.BranchWorkspacesProvider(input)
		for (const fn of effects.splice(0)) fn()
	}
	async function flush() {
		for (let i = 0; i < 15; i++) {
			await Promise.resolve()
			if (dirty) render()
		}
	}
	render()
	await flush()
	return {
		calls,
		events,
		navigator,
		location,
		replacements,
		input,
		preferences,
		render,
		flush,
		get value() {
			return context.value
		},
		get tree() {
			return tree
		},
		switcher: () => mod.BranchWorkspaceSwitcher({}),
		async confirm() {
			const button = nodes(tree).find(n => n.type === "AlertDialogAction")
			button.props.onClick()
			await flush()
		},
		async cancel() {
			nodes(tree)
				.find(n => n.type === "AlertDialog")
				.props.onOpenChange(false)
			await flush()
		},
	}
}
test("administrators see only company branch choices and All branches is reporting scope", async () => {
	const f = await mount({ preference: null })
	assert.equal(f.value.branchId, null)
	assert.equal(f.value.isAdmin, true)
	const switcher = nodes(f.switcher())
	const select = switcher.find(n => n.type === "Select")
	const options = switcher.filter(n => n.type === "SelectItem")
	assert.deepEqual(
		options.map(n => n.props.value),
		["all", 1, 2]
	)
	assert.match(text(options[0]), /reporting only/i)
	assert.equal(select.props.value, "all")
	select.props.onValueChange(2)
	await f.flush()
	assert.equal(f.value.branchId, null)
	assert.equal(f.events.length, 0)
	await f.cancel()
	assert.equal(f.events.length, 0)
	nodes(f.switcher())
		.find(n => n.type === "Select")
		.props.onValueChange(2)
	await f.flush()
	await f.confirm()
	assert.equal(f.value.branchId, 2)
	assert.deepEqual(f.events, ["suspend", "cancel", "clear"])
	assert.equal(f.calls.at(-1), 2)
	assert.match(f.value.scopeKey, /company-a:branch:2/)
	nodes(f.switcher())
		.find(n => n.type === "Select")
		.props.onValueChange("all")
	await f.flush()
	await f.confirm()
	assert.equal(f.value.branchId, null)
})
test("directory refresh keeps the active workspace and discards a response superseded by a switch", async () => {
	const updated = structuredClone(directory)
	let delayed
	const f = await mount({
		preference: 1,
		onLoad: selected =>
			selected === undefined && delayed ? delayed.promise : structuredClone(updated),
	})
	updated.branches.push({ id: 3, name: "East", code: "003", isHeadOffice: false })
	await f.value.refreshDirectory()
	await f.flush()
	assert.equal(f.value.branchId, 1)
	assert.equal(f.value.branches.length, 3)
	assert.deepEqual(f.events, [])
	delayed = Promise.withResolvers()
	const pending = f.value.refreshDirectory()
	f.value.switchTo(2)
	await f.flush()
	await f.confirm()
	delayed.resolve({ ...directory, companyId: "old-company" })
	await pending
	await f.flush()
	assert.equal(f.value.branchId, 2)
	assert.equal(f.value.isStale, false)
	assert.equal(f.value.branches.length, 3)
})
test("directory refresh fails closed when a selected branch disappears", async () => {
	const data = structuredClone(directory)
	const f = await mount({ preference: 2, data })
	data.branches.pop()
	await assert.rejects(f.value.refreshDirectory(), /Branch access changed/)
	await f.flush()
	assert.equal(f.value.isStale, true)
})
test("only a successful branch switch resets the invoice link and search while keeping the page", async () => {
	const pathname = "/accounting/sales-invoice"
	const search = "?invoice=482&search=000027"
	const hash = "#invoice-preview"
	let verify = false
	const f = await mount({
		preference: 1,
		path: `${pathname}${search}${hash}`,
		onLoad: selected => {
			if (selected === 2 && !verify) throw new Error("Access denied")
			return structuredClone(directory)
		},
	})
	assert.equal(f.location.search, search)
	assert.equal(f.location.hash, hash)
	f.value.switchTo(2)
	await f.flush()
	await f.cancel()
	assert.deepEqual(f.replacements, [])
	f.value.switchTo(2)
	await f.flush()
	await f.confirm()
	assert.equal(f.value.branchId, 1)
	assert.deepEqual(f.replacements, [])
	verify = true
	f.value.switchTo(2)
	await f.flush()
	await f.confirm()
	assert.equal(f.value.branchId, 2)
	assert.deepEqual(f.replacements, [pathname])
	assert.equal(f.location.search, "")
	assert.equal(f.location.hash, "")
})
test("staff have a fixed assigned branch and cannot open another branch or All branches", async () => {
	const f = await mount({
		preference: 1,
		data: { ...directory, isAdmin: false, assignedBranchId: 2, branches: [directory.branches[1]] },
	})
	assert.equal(f.value.branchId, 2)
	assert.equal(
		nodes(f.switcher()).some(n => n.type === "Select"),
		false
	)
	f.value.switchTo(null)
	f.value.switchTo(1)
	await f.flush()
	assert.equal(f.value.branchId, 2)
	assert.equal(f.events.length, 0)
})
test("restored branch choices are server verified and invalid preferences use the unique head office", async () => {
	const f = await mount({ preference: 2 })
	assert.equal(f.value.branchId, 2)
	assert.deepEqual(f.calls, [undefined, 2])
	const bad = await mount({ preference: 99 })
	assert.equal(bad.value.branchId, 1)
	assert.deepEqual(bad.calls, [undefined, 1])
})

test("a new administrator defaults to the sole active branch and verifies it before opening invoices", async () => {
	const single = { ...directory, branches: [directory.branches[1]] }
	let accept
	const verification = new Promise(resolve => {
		accept = resolve
	})
	const f = await mount({
		data: single,
		onLoad: selected => (selected === undefined ? structuredClone(single) : verification),
	})
	assert.deepEqual(f.calls, [undefined, 2])
	assert.equal(f.value.isLoading, true)
	assert.equal(
		nodes(f.tree).some(node => node.type === "InvoicePage"),
		false
	)
	accept(single)
	await f.flush()
	assert.equal(f.value.branchId, 2)
	assert.equal(f.value.isLoading, false)
	assert.equal(
		nodes(f.tree).some(node => node.type === "InvoicePage"),
		true
	)
})

test("a new administrator with several branches defaults only to a unique head office", async () => {
	const f = await mount()
	assert.equal(f.value.branchId, 1)
	assert.deepEqual(f.calls, [undefined, 1])
	for (const branches of [
		directory.branches.map(branch => ({ ...branch, isHeadOffice: false })),
		directory.branches.map(branch => ({ ...branch, isHeadOffice: true })),
		[],
	]) {
		const ambiguous = await mount({ data: { ...directory, branches } })
		assert.equal(ambiguous.value.branchId, null)
		assert.deepEqual(ambiguous.calls, [undefined])
	}
})

test("an explicit saved All branches choice stays reporting scope even with a sole branch", async () => {
	const f = await mount({
		preference: null,
		data: { ...directory, branches: [directory.branches[1]] },
	})
	assert.equal(f.value.branchId, null)
	assert.deepEqual(f.calls, [undefined])
})

test("rejected default verification never mounts invoice content", async () => {
	const f = await mount({
		onLoad: selected => {
			if (selected !== undefined) throw new Error("Default branch access could not be verified")
			return structuredClone(directory)
		},
	})
	assert.deepEqual(f.calls, [undefined, 1])
	assert.equal(
		nodes(f.tree).some(node => node.type === "InvoicePage"),
		false
	)
	assert.match(text(f.tree), /Branch access could not be verified/)
})

test("an offline directory failure preserves the captured branch instead of defaulting to another", async () => {
	const f = await mount({
		online: false,
		fail: true,
		data: { ...directory, branches: [directory.branches[1]] },
	})
	assert.equal(f.value.branchId, 1, "the prepared context captured branch 1")
	assert.equal(f.value.assignedBranchId, 1)
	assert.deepEqual(f.calls, [undefined])
	assert.equal(
		nodes(f.tree).some(node => node.type === "InvoicePage"),
		true
	)
})
test("offline switching and rejected directory reads cannot replace the active invoice context", async () => {
	const f = await mount({ preference: 1 })
	f.navigator.onLine = false
	f.value.switchTo(2)
	await f.flush()
	await f.confirm()
	assert.equal(f.value.branchId, 1)
	assert.equal(f.events.length, 0)
	assert.match(f.value.error, /Connect/)
	const denied = await mount({ fail: true })
	assert.equal(
		nodes(denied.tree).some(n => n.type === "InvoicePage"),
		false
	)
	assert.match(text(denied.tree), /could not be verified/)
})

test("a revoked selected branch invalidates the rendered workspace instead of leaving cached data visible", async () => {
	let stale = false
	const host = {
		location: { href: "https://app.test/dashboard", origin: "https://app.test" },
		fetch: async () =>
			Response.json(
				{ message: "The selected branch is not active in this company workspace." },
				{ status: 403 }
			),
	}
	policy.installBranchWorkspaceGuard(
		host,
		{ userId: "u", companyId: "c" },
		() => 2,
		() => {
			stale = true
		}
	)
	await host.fetch("/api/v1/invoices")
	assert.equal(stale, true)
})

test("identical query keys hash separately for different company and branch workspaces", () => {
	const module = load("apps/web/services/tanstack-query/query-client.ts", {
		"react": { cache: fn => fn },
		"@orpc/client/standard": {
			StandardRPCJsonSerializer: class {
				serialize(value) {
					return [value, null]
				}
			},
		},
		"@tanstack/react-query": {
			defaultShouldDehydrateQuery: () => false,
			isServer: false,
			MutationCache: class {},
			QueryClient: class {
				constructor(options) {
					this.options = options
				}
			},
		},
		"./mutation-toast": {
			notifyMutationError() {},
			notifyMutationPending() {},
			notifyMutationSuccess() {},
		},
	})
	const hash = scope =>
		module
			.createQueryClient(scope)
			.options.defaultOptions.queries.queryKeyHashFn(["invoice-list", {}])
	assert.notEqual(hash("u:company-a:branch:1"), hash("u:company-a:branch:2"))
	assert.notEqual(hash("u:company-a:branch:1"), hash("u:company-b:branch:1"))
	assert.equal(hash("u:company-a:branch:1"), hash("u:company-a:branch:1"))
})
