import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import { createRequire } from "node:module"
import { resolve } from "node:path"
import test from "node:test"
import vm from "node:vm"

const root = resolve(import.meta.dirname, "../..")
const ts = createRequire(resolve(root, "package.json"))("typescript")
const origin = "https://accounting.example.test"
const shellUrl = `${origin}/offline`
const currentCache = "qacctg-public-offline-v2"
const routeModule = { exports: {} }
vm.runInNewContext(
	ts.transpileModule(
		readFileSync(resolve(root, "apps/web/app/offline-worker.js/route.ts"), "utf8"),
		{ compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }
	).outputText,
	{ module: routeModule, exports: routeModule.exports, Response }
)
const workerSource = await routeModule.exports.GET().text()

const publicShell = () =>
	new Response("<!doctype html><h1>Saved workspace</h1>", {
		headers: { "Content-Type": "text/html", "X-QAcctg-Offline-Shell": "1" },
	})
const settle = async () => {
	for (let index = 0; index < 20; index++) await Promise.resolve()
}
function deferred() {
	let resolvePromise, rejectPromise
	const promise = new Promise((resolve, reject) => {
		resolvePromise = resolve
		rejectPromise = reject
	})
	return { promise, resolve: resolvePromise, reject: rejectPromise }
}
function timers() {
	let now = 0,
		nextId = 1
	const scheduled = new Map()
	return {
		setTimeout(callback, delay) {
			const id = nextId++
			scheduled.set(id, { at: now + delay, callback })
			return id
		},
		clearTimeout(id) {
			scheduled.delete(id)
		},
		async advance(ms) {
			now += ms
			for (const [id, timer] of [...scheduled]) {
				if (timer.at > now) continue
				scheduled.delete(id)
				timer.callback()
			}
			await settle()
		},
	}
}
function workspaceWorker({ fetch = async () => publicShell(), cached = true } = {}) {
	const listeners = new Map()
	const stores = new Map()
	const deleted = []
	const clock = timers()
	let claimed = 0,
		activated = 0,
		storageAccesses = 0
	if (cached) stores.set(currentCache, new Map([[shellUrl, publicShell()]]))
	const cacheStorage = {
		async keys() {
			return [...stores.keys()]
		},
		async delete(name) {
			deleted.push(name)
			return stores.delete(name)
		},
		async open(name) {
			if (!stores.has(name)) stores.set(name, new Map())
			const entries = stores.get(name)
			return {
				async match(url) {
					return entries.get(String(url))?.clone()
				},
				async put(url, response) {
					entries.set(String(url), response.clone())
				},
			}
		},
	}
	vm.runInNewContext(workerSource, {
		self: {
			location: new URL("/offline-worker.js", origin),
			clients: {
				async claim() {
					claimed++
				},
			},
			async skipWaiting() {
				activated++
			},
			addEventListener(name, callback) {
				listeners.set(name, callback)
			},
		},
		fetch,
		caches: cacheStorage,
		URL,
		Response,
		AbortController,
		...clock,
		get indexedDB() {
			storageAccesses++
			throw new Error("Navigation fallback must not access saved records or drafts.")
		},
	})
	return {
		clock,
		stores,
		deleted,
		get claimed() {
			return claimed
		},
		get activated() {
			return activated
		},
		get storageAccesses() {
			return storageAccesses
		},
		navigate(path = "/dashboard", overrides = {}) {
			let response
			listeners.get("fetch")({
				request: {
					url: new URL(path, origin).href,
					method: "GET",
					mode: "navigate",
					headers: new Headers(),
					...overrides,
				},
				respondWith(value) {
					response = value
				},
			})
			return response
		},
		async lifecycle(name) {
			let completion
			listeners.get(name)({
				waitUntil(value) {
					completion = value
				},
			})
			await completion
		},
	}
}

test("a slow dashboard response remains pending past seven seconds and then renders normally", async () => {
	const request = deferred()
	const worker = workspaceWorker({
		fetch: (_input, options) => {
			options?.signal?.addEventListener("abort", () => request.reject(new Error("Aborted")))
			return request.promise
		},
	})
	let settled = false
	const navigation = worker.navigate().then(response => {
		settled = true
		return response
	})
	await worker.clock.advance(8_000)
	assert.equal(settled, false, "a slow server must not be mistaken for an offline device")
	const dashboard = new Response("<h1>Dashboard</h1>", { headers: { "Content-Type": "text/html" } })
	request.resolve(dashboard)
	assert.equal(await navigation, dashboard)
})

test("received HTTP errors stay visible instead of being replaced by saved workspace HTML", async () => {
	for (const status of [401, 403, 404, 500, 503]) {
		const serverResponse = new Response(`Server response ${status}`, { status })
		const worker = workspaceWorker({ fetch: async () => serverResponse })
		assert.equal(await worker.navigate(), serverResponse)
	}
})

test("a failed accounting navigation redirects to an explicit saved workspace URL with its return path", async () => {
	const worker = workspaceWorker({
		fetch: async () => {
			throw new TypeError("Failed to fetch")
		},
	})
	const response = await worker.navigate("/accounting/sales-invoice?status=draft&customer=42")
	assert.equal(response.status, 302)
	const location = new URL(response.headers.get("Location"), origin)
	assert.equal(location.origin, origin)
	assert.equal(location.pathname, "/offline")
	assert.equal(
		location.searchParams.get("returnTo"),
		"/accounting/sales-invoice?status=draft&customer=42"
	)
	assert.equal(location.searchParams.get("reason"), "connection")
	assert.equal(worker.storageAccesses, 0)
})

test("a disconnected visit to the saved workspace serves its cached public shell without a redirect loop", async () => {
	const worker = workspaceWorker({
		fetch: async () => {
			throw new TypeError("Failed to fetch")
		},
	})
	const response = await worker.navigate("/offline?returnTo=%2Fdashboard&reason=connection")
	assert.equal(response.status, 200)
	assert.equal(response.headers.get("X-QAcctg-Offline-Shell"), "1")
	assert.match(await response.text(), /Saved workspace/)
	assert.equal(response.headers.get("Location"), null)
})

test("a network failure without a prepared public shell returns an actionable unavailable response", async () => {
	const worker = workspaceWorker({
		cached: false,
		fetch: async () => {
			throw new TypeError("Failed to fetch")
		},
	})
	const response = await worker.navigate()
	assert.equal(response.status, 503)
	assert.match(await response.text(), /not been prepared|Reconnect/i)
	assert.equal(response.headers.get("Location"), null)
})

test("API, POST, React server component, cross-origin and unrelated navigations are left untouched", () => {
	const worker = workspaceWorker({
		fetch: () => {
			throw new Error("Unexpected interception")
		},
	})
	for (const [path, overrides] of [
		["/dashboard", { method: "POST" }],
		["/api/v1/offline/context", {}],
		["/dashboard", { mode: "cors" }],
		["/dashboard", { headers: new Headers({ RSC: "1" }) }],
		["/dashboard?_rsc=payload", {}],
		["https://another.example.test/dashboard", {}],
		["/login", {}],
	])
		assert.equal(worker.navigate(path, overrides), undefined, path)
})

test("installation only stores the verified public HTML shell", async () => {
	const calls = []
	const worker = workspaceWorker({
		cached: false,
		fetch: async (url, options) => {
			calls.push({ url, options })
			return publicShell()
		},
	})
	await worker.lifecycle("install")
	assert.equal(calls[0].url, shellUrl)
	assert.equal(calls[0].options.credentials, "omit")
	assert.equal(
		worker.stores.get(currentCache).get(shellUrl).headers.get("X-QAcctg-Offline-Shell"),
		"1"
	)
	assert.equal(worker.activated, 1)
	assert.equal(worker.storageAccesses, 0)
})

test("installation rejects error pages, private HTML, and non-HTML responses", async () => {
	for (const response of [
		new Response("Server unavailable", {
			status: 503,
			headers: { "X-QAcctg-Offline-Shell": "1", "Content-Type": "text/html" },
		}),
		new Response("Signed in dashboard", { headers: { "Content-Type": "text/html" } }),
		new Response("{}", {
			headers: { "X-QAcctg-Offline-Shell": "1", "Content-Type": "application/json" },
		}),
	]) {
		const worker = workspaceWorker({ cached: false, fetch: async () => response })
		await assert.rejects(
			worker.lifecycle("install"),
			/public offline workspace could not be prepared/i
		)
		assert.equal(worker.stores.size, 0)
		assert.equal(worker.activated, 0)
	}
})

test("activation removes only obsolete public shell caches and preserves other storage", async () => {
	const worker = workspaceWorker()
	for (const name of [
		"qacctg-public-offline-v1",
		"other-application-cache",
		"qacctg-saved-records",
	])
		worker.stores.set(name, new Map())
	await worker.lifecycle("activate")
	assert.deepEqual(worker.deleted, ["qacctg-public-offline-v1"])
	assert.deepEqual(
		[...worker.stores.keys()],
		[currentCache, "other-application-cache", "qacctg-saved-records"]
	)
	assert.equal(worker.claimed, 1)
	assert.equal(worker.storageAccesses, 0)
})
