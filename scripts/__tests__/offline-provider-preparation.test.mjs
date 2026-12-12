import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import { createRequire } from "node:module"
import { resolve } from "node:path"
import test from "node:test"
import vm from "node:vm"

const root = resolve(import.meta.dirname, "../..")
const ts = createRequire(resolve(root, "package.json"))("typescript")
function load(path, imports, globals) {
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
			Error,
			TypeError,
			AbortController,
			AbortSignal,
			require(name) {
				assert.ok(Object.hasOwn(imports, name), `Unexpected offline import: ${name}`)
				return imports[name]
			},
			...globals,
		}
	)
	return module.exports
}
const settle = async () => {
	for (let i = 0; i < 50; i++) await Promise.resolve()
}

test("preparation waits for an updated worker and caches only the current page", async () => {
	const listeners = new Map()
	const sent = []
	const installing = {
		state: "installing",
		addEventListener: (name, fn) => listeners.set(name, fn),
		removeEventListener: name => listeners.delete(name),
		postMessage(message, ports) {
			sent.push(message)
			ports[0].reply({ ok: true })
		},
	}
	const helper = load(
		"apps/web/features/offline/lib/offline-preparation.ts",
		{},
		{
			window: {
				isSecureContext: true,
				indexedDB: {},
				location: new URL("https://app.example/accounting/sales-invoice?invoice=42"),
				setTimeout,
				clearTimeout,
			},
			navigator: {
				serviceWorker: {
					async register() {
						return {
							installing,
							active: {
								state: "activated",
								postMessage() {
									assert.fail("Old worker used")
								},
							},
						}
					},
				},
			},
			MessageChannel: class {
				constructor() {
					this.port1 = { close() {} }
					this.port2 = { reply: data => this.port1.onmessage({ data }) }
				}
			},
		}
	)
	const first = helper.prepareOfflineShell()
	assert.equal(helper.prepareOfflineShell(), first, "Concurrent preparation shares one request")
	await settle()
	assert.equal(sent.length, 0)
	installing.state = "activated"
	listeners.get("statechange")()
	await first
	assert.deepEqual(JSON.parse(JSON.stringify(sent)), [
		{
			type: "QACCTG_CACHE_OFFLINE_SHELL",
			paths: ["/accounting/sales-invoice?invoice=42"],
		},
	])
	assert.equal(listeners.size, 0)
})

function providerFixture({
	online = false,
	company = "company-a",
	denied = false,
	branchWorkspace = null,
	savedBranch,
	mutations = [{ id: "pending-a", status: "pending" }],
} = {}) {
	const order = []
	const context = {
		userId: "user-a",
		companyId: company,
		...(savedBranch === undefined ? {} : { branchId: savedBranch }),
		allowedRoutes: ["/accounting/sales-invoice"],
		expiresAt: "2030-01-01T00:00:00Z",
		name: "Synthetic company",
	}
	let state = { context, ready: true, online, syncing: false, pending: 1, failed: 0, error: null }
	const saved = { queries: [{ queryKey: ["customers"], state: { data: [{ id: 1 }] } }] }
	const runtime = {
		async getState() {
			order.push("state")
			return state
		},
		async listMutations() {
			return mutations
		},
		async readQueryCache() {
			order.push("read")
			return saved
		},
		async writeQueryCache() {
			order.push("write")
		},
		onChange() {
			return () => {}
		},
		async suspend() {
			state = { ...state, context: null }
			order.push("suspend")
		},
		async activate() {
			order.push("activate")
		},
		async sync() {
			order.push("sync")
		},
		async refresh() {
			order.push("refresh")
		},
	}
	let cursor = 0
	const states = [],
		effects = [],
		cleanups = []
	let mounted = false,
		value
	const client = {
		getQueryCache: () => ({
			subscribe() {
				order.push("subscribe")
				return () => {}
			},
		}),
		async invalidateQueries() {},
	}
	const react = {
		createContext: () => ({ Provider: "OfflineContextProvider" }),
		useContext() {
			return value
		},
		useCallback: fn => fn,
		useState(initial) {
			const index = cursor++
			if (!(index in states)) states[index] = initial
			return [
				states[index],
				next => {
					states[index] = next
				},
			]
		},
		useEffect(fn) {
			if (!mounted) effects.push(fn)
		},
	}
	const window = {
		qacctgOffline: undefined,
		setTimeout: () => 1,
		clearTimeout() {},
		addEventListener() {},
		removeEventListener() {},
	}
	const provider = load(
		"apps/web/features/offline/components/offline-provider.tsx",
		{
			react,
			"react/jsx-runtime": {
				jsx: (_type, props) => {
					value = props.value
					return props
				},
			},
			"@tanstack/react-query": {
				useQueryClient: () => client,
				hydrate(_client, data) {
					assert.equal(data, saved)
					order.push("hydrate")
				},
				dehydrate: () => saved,
			},
			"@/features/branch-workspaces/components/branch-workspaces-provider": {
				useOptionalBranchWorkspaces: () => branchWorkspace,
			},
			"@/services/tanstack-query/query-client": { getQueryClient: () => client },
			"../lib/offline-runtime": {
				startOfflineRuntime() {
					window.qacctgOffline = runtime
					order.push("start")
					return runtime
				},
			},
			"../lib/offline-preparation": {
				async hasSavedOfflinePage() {
					return true
				},
				async prepareOfflineShell() {
					order.push("prepare")
				},
			},
		},
		{
			window,
			navigator: { onLine: online },
			async fetch() {
				order.push("network")
				if (denied) return { ok: false, status: 403 }
				throw new TypeError("Failed to fetch")
			},
		}
	)
	const render = () => {
		cursor = 0
		provider.OfflineProvider({ userId: "user-a", companyId: "company-a", children: null })
		if (!mounted) {
			mounted = true
			for (const effect of effects) cleanups.push(effect())
		}
		return value
	}
	return { order, render, cleanup: () => cleanups.forEach(fn => fn?.()) }
}

test("cold offline initialization starts storage, restores queries, and exposes pending work without a network request", async () => {
	const fixture = providerFixture()
	fixture.render()
	await settle()
	const value = fixture.render()
	assert.equal(value.ready, true)
	assert.equal(value.busy, false)
	assert.equal(value.error, null)
	assert.equal(value.drafts[0].id, "pending-a")
	assert.equal(fixture.order.includes("network"), false)
	assert.ok(fixture.order.indexOf("hydrate") < fixture.order.indexOf("subscribe"))
	fixture.cleanup()
})

test("a saved different company never hydrates or enables the offline workspace", async () => {
	const fixture = providerFixture({ company: "company-b" })
	fixture.render()
	await settle()
	const value = fixture.render()
	assert.equal(value.ready, false)
	assert.equal(value.state, null)
	assert.equal(fixture.order.includes("hydrate"), false)
	assert.match(value.error, /Open this company online first/)
	fixture.cleanup()
})

test("retained acknowledgments remain visible separately from unsynced intents after reload", async () => {
	const f = providerFixture({
		mutations: [
			{ id: "pending-a", status: "pending" },
			...Array.from({ length: 21 }, (_, index) => ({
				id: `receipt-${index}`,
				status: "synced",
				result: { recordId: String(index + 1), referenceNo: `BR-${index + 1}` },
			})),
		],
	})
	f.render()
	await settle()
	const value = f.render()
	assert.deepEqual(
		Array.from(value.drafts, row => row.id),
		["pending-a"]
	)
	assert.equal(value.syncedDrafts.length, 20)
	assert.equal(value.syncedDrafts[0].id, "receipt-20")
	assert.equal(value.syncedDrafts.at(-1).id, "receipt-1")
	f.cleanup()
})

test("network failure retains a prepared matching lease, while an explicit access denial disables it", async () => {
	for (const denied of [false, true]) {
		const fixture = providerFixture({ online: true, denied })
		fixture.render()
		await settle()
		const value = fixture.render()
		assert.equal(value.ready, !denied)
		assert.equal(fixture.order.includes("suspend"), denied)
		if (denied) assert.equal(value.state, null)
		fixture.cleanup()
	}
})

test("a prepared different branch never hydrates the active branch query cache", async () => {
	const f = providerFixture({ branchWorkspace: { branchId: 2 }, savedBranch: 1 })
	f.render()
	await settle()
	const value = f.render()
	assert.equal(value.ready, false)
	assert.equal(value.state, null)
	assert.equal(f.order.includes("hydrate"), false)
	f.cleanup()
})
