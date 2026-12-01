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
const currentCache = "qacctg-public-offline-v4"
const routeModule = { exports: {} }
vm.runInNewContext(
	ts.transpileModule(
		readFileSync(resolve(root, "apps/web/app/offline-worker.js/route.ts"), "utf8"),
		{ compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }
	).outputText,
	{
		module: routeModule,
		exports: routeModule.exports,
		Response,
		require(name) {
			if (String(name).includes("app-routes") || String(name).includes("@repo/contracts"))
				return {
					APP_ROUTE_PATHS: ["/accounting", "/accounting/schedules"],
					DASHBOARD_ROUTE: "/dashboard",
				}
			throw new Error(`Unexpected worker import: ${name}`)
		},
	}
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

test("a failed accounting navigation replays the last opened page instead of leaving the app", async () => {
	let online = true
	const page = new Response('<h1 data-qacctg-workspace="">Schedules</h1>', {
		headers: { "Content-Type": "text/html" },
	})
	const worker = workspaceWorker({
		fetch: async () => {
			if (!online) throw new TypeError("Failed to fetch")
			return page
		},
	})
	assert.equal(await worker.navigate("/accounting/schedules"), page)
	online = false
	const replay = await worker.navigate("/accounting/schedules")
	assert.equal(replay.status, 200)
	assert.match(await replay.text(), /Schedules/)
	assert.equal(replay.headers.get("Location"), null)
	const unseen = await worker.navigate("/accounting/sales-invoice?status=draft")
	assert.equal(unseen.status, 503)
	assert.equal(unseen.headers.get("Location"), null)
	assert.equal(worker.storageAccesses, 0)
})

test("an offline visit to a page that was not opened still stays in the cached workspace", async () => {
	const worker = workspaceWorker({
		fetch: async () => {
			throw new TypeError("Failed to fetch")
		},
	})
	worker.stores
		.get(currentCache)
		.set(
			`${origin}/dashboard`,
			new Response("<h1>Dashboard</h1>", { headers: { "Content-Type": "text/html" } })
		)
	const response = await worker.navigate("/accounting/audit-trail")
	assert.equal(response.status, 200)
	assert.match(await response.text(), /Dashboard/)
	assert.equal(response.headers.get("Location"), null)
	for (const path of [
		"/accounting/sales-invoice?invoice=42",
		"/accounting/sales-invoice/scan/42",
	]) {
		const invoice = await worker.navigate(path)
		assert.equal(invoice.status, 503, path)
		assert.doesNotMatch(await invoice.text(), /Dashboard/)
	}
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
	assert.match(await response.text(), /not saved on this device/i)
	assert.equal(response.headers.get("Location"), null)
})

test("API, POST, cross-origin and unrelated navigations are left untouched", () => {
	const worker = workspaceWorker({
		fetch: () => {
			throw new Error("Unexpected interception")
		},
	})
	for (const [path, overrides] of [
		["/dashboard", { method: "POST" }],
		["/api/v1/offline/context", {}],
		["/dashboard", { mode: "cors" }],
		["https://another.example.test/dashboard", {}],
		["/login", {}],
	])
		assert.equal(worker.navigate(path, overrides), undefined, path)
})

test("installation caches every workspace route", async () => {
	const calls = []
	const worker = workspaceWorker({
		cached: false,
		fetch: async (url, options) => {
			calls.push({ url: String(url), options })
			return new Response(
				'<html data-qacctg-workspace=""><script src="/_next/static/app.js"></script></html>',
				{
					headers: { "Content-Type": "text/html" },
				}
			)
		},
	})
	await worker.lifecycle("install")
	assert.ok(calls.some(call => call.url.endsWith("/dashboard")))
	assert.ok(calls.some(call => call.url.endsWith("/accounting/schedules")))
	assert.equal(calls[0].options.credentials, "include")
	assert.equal(worker.activated, 1)
	assert.equal(worker.storageAccesses, 0)
})

test("installation fails when no workspace page can be saved", async () => {
	const worker = workspaceWorker({
		cached: false,
		fetch: async () => new Response("{}", { headers: { "Content-Type": "application/json" } }),
	})
	await assert.rejects(worker.lifecycle("install"), /could not be saved for offline use/i)
	assert.equal(worker.activated, 0)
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
